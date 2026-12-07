import {
  SHIP_STEP,
  ShipAttachStepSchema,
  ShipPromoteStepSchema,
  UploadResultSchema,
} from '@daybreak/contracts';
import type { StepExecutor } from '@daybreak/agent';
import { appError } from '@daybreak/core';
import {
  attachBuildToVersion,
  readBuilds,
  setExportCompliance,
  type createAscClient,
} from '@daybreak/connector-app-store-connect';
import { releaseToProduction, type createPlayClient } from '@daybreak/connector-google-play';

type Asc = ReturnType<typeof createAscClient>;
type Play = ReturnType<typeof createPlayClient>;

export interface ShipDeps {
  ascAppId: string;
  asc(): Promise<Asc>;
  play(): Promise<{ http: Play; pkg: string }>;
  /** What an earlier step of the same plan returned. */
  stepResult(stepId: string): unknown;
  sleep?(ms: number): Promise<void>;
  now?(): number;
}

const POLL_MS = 60_000;

function uploaded(deps: ShipDeps, stepId: string) {
  const r = UploadResultSchema.safeParse(deps.stepResult(stepId));
  if (!r.success)
    throw appError('NOT_FOUND', 'The upload step hasn’t finished, so there’s no build to use yet.');
  return r.data;
}

/**
 * The steps of a ship plan that act on the build the plan itself uploaded
 * (ADR 0026). Both are "ensure"s: applying the plan again after a timeout
 * picks up where it stopped.
 */
export function shipExecutors(deps: ShipDeps): Record<string, StepExecutor> {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? Date.now;
  return {
    [SHIP_STEP.attach]: async (raw) => {
      const step = ShipAttachStepSchema.parse(raw);
      const up = uploaded(deps, step.uploadStepId);
      if (!up.buildNumber)
        throw appError(
          'NOT_FOUND',
          'Daybreak couldn’t read the build number from the .ipa. Attach the build from the app’s Builds tab once Apple has processed it.',
        );
      if (up.version && up.version !== step.versionString)
        throw appError(
          'INVALID_INPUT',
          `The build is version ${up.version}, not ${step.versionString}. Change the version in your project (or ship ${up.version}) and draft the plan again.`,
        );
      const http = await deps.asc();
      const deadline = now() + step.waitMinutes * 60_000;
      for (;;) {
        const build = (await readBuilds(http, deps.ascAppId, 25)).find(
          (b) => b.buildNumber === up.buildNumber && b.version === step.versionString,
        );
        if (build?.processingState === 'VALID') {
          if (build.usesNonExemptEncryption === null)
            await setExportCompliance(http, {
              buildId: build.id,
              usesNonExemptEncryption: step.usesNonExemptEncryption,
            });
          const r = await attachBuildToVersion(http, deps.ascAppId, {
            versionString: step.versionString,
            buildId: build.id,
            expectedCurrentBuildId: step.expectedCurrentBuildId,
          });
          return { ...r, buildId: build.id, buildNumber: up.buildNumber };
        }
        if (build && ['INVALID', 'FAILED'].includes(build.processingState))
          throw appError(
            'STORE_REJECTED',
            `Apple couldn’t process build ${up.buildNumber}. App Store Connect emails the reason; fix it and ship again.`,
          );
        if (now() + POLL_MS > deadline)
          throw appError(
            'UNAVAILABLE',
            `Apple is still processing build ${up.buildNumber}. Apply the plan again in a few minutes; it carries on from here.`,
            true,
          );
        await sleep(POLL_MS);
      }
    },
    [SHIP_STEP.promote]: async (raw) => {
      const step = ShipPromoteStepSchema.parse(raw);
      const up = uploaded(deps, step.uploadStepId);
      if (up.versionCode === undefined)
        throw appError('NOT_FOUND', 'The upload didn’t report a version code.');
      const { http, pkg } = await deps.play();
      return releaseToProduction(http, pkg, {
        versionCodes: [String(up.versionCode)],
        userFraction: step.userFraction,
        ...(step.notes ? { notes: step.notes } : {}),
      });
    },
  };
}
