import {
  BUILD_UPLOAD_STEP,
  BuildUploadStepSchema,
  type BuildStore,
  type Plan,
  type ReleaseBuild,
} from '@daybreak/contracts';
import { PlanBuilder } from './plan-builder';

const WHERE: Record<BuildStore, string> = {
  app_store: 'TestFlight',
  google_play: 'Google Play internal testing',
};

/**
 * One step: build the approved commit in a clean copy and upload it for
 * testers. Uploads only reach test tracks; releasing to customers stays a
 * separate plan.
 */
export function buildUploadPlan(input: {
  appId: string;
  appName: string;
  store: BuildStore;
  build: ReleaseBuild;
  commit: { sha: string; branch: string | null; subject: string };
  notes?: string;
  goal?: string;
}): Plan {
  const at = `${input.commit.branch ? `${input.commit.branch} @ ` : ''}${input.commit.sha.slice(0, 7)}`;
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'build_upload',
    title: `Build ${input.appName} and upload to ${WHERE[input.store]}`,
    goal: input.goal ?? `Get the latest commit to testers on ${WHERE[input.store]}`,
  });
  plan.add({
    kind: BUILD_UPLOAD_STEP,
    input: BuildUploadStepSchema.parse({
      store: input.store,
      commit: input.commit.sha,
      build: input.build,
      ...(input.notes && input.store === 'google_play' ? { notes: input.notes } : {}),
    }),
    title: `Build ${at} and upload to ${WHERE[input.store]}`,
    detail: `${input.build.argv.join(' ')}${input.build.cwd ? ` in ${input.build.cwd}` : ''} · “${input.commit.subject.slice(0, 80)}”${input.build.copyFiles.length ? ` · copies ${input.build.copyFiles.join(', ')}` : ''}`,
    change: 'create',
    group: WHERE[input.store],
  });
  return plan.finalize();
}
