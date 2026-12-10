import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import {
  BUILD_UPLOAD_STEP,
  BuildUploadStepSchema,
  COMMAND_STEP,
  type App,
  type AppEvent,
  type TestCommand,
} from '@daybreak/contracts';
import {
  applyPlan,
  ASC_STEP,
  ASO_STEP,
  SHOT_STEP,
  APP_INFO_STEP,
  AGE_RATING_STEP,
  BUILD_STEP,
  LISTING_STEP,
  PLAY_STEP,
  RELEASE_STEP,
  ROLLOUT_STEP,
  PLAY_LISTING_STEP,
  PRICE_STEP,
  REPLY_STEP,
  type StepExecutor,
} from '@daybreak/agent';
import { appError, type AuditLog } from '@daybreak/core';
import {
  createAscClient,
  ensureAvailability,
  ensureGroup,
  ensureIntroOffer,
  ensurePrice,
  ensureSubscription,
  updateListingField,
  updateAppStoreSettings,
  enableAnalytics,
  uploadScreenshot,
  orderScreenshots,
  deleteScreenshot,
  replyToAscReview,
  addBuildToGroup,
  attachBuild,
  setExportCompliance,
  setWhatToTest,
  submitBetaReview,
  ensureVersion,
  setReleaseOptions,
  attachBuildToVersion,
  setVersionText,
  ensureReviewDetails,
  submitForReview,
  ensurePhasedReleaseState,
  changePriceForNewSubscribers,
  type ListingField,
  type ReleaseType,
  type ReviewDetails,
  type VersionTextField,
  type OfferDuration,
  type Period,
} from '@daybreak/connector-app-store-connect';
import {
  activatePlayBasePlan,
  createPlayClient,
  ensurePlaySubscription,
  ensurePlayTrial,
  ensurePlayRollout,
  ensurePlayListingField,
  changePlayPriceForNewSubscribers,
  parseServiceAccount,
  replyToPlayReview,
} from '@daybreak/connector-google-play';
import type { PlanRepoImpl } from '@daybreak/db';
import type { WorkerRequests } from '../shared/worker-protocol';
import { repoFixExecutors } from './repo-fix';
import type { CommandRuns } from './command-runs';
import { githubExecutors } from './github-issues';
import { pullRequestExecutors } from './github-pr';
import { shipExecutors } from './ship-executors';
import { localizationExecutors } from './localization-executors';
import { offerExecutors } from './offer-executors';
import { storePageExecutors } from './store-page-executors';
import { repoChangesExecutors } from './repo-changes';
import { commandSetupExecutors, type CommandSetupDeps } from './command-setup-executors';
import { uploadAab, uploadIpa } from './release-upload';
import { testEnv } from './test-runner';
import { effectivePath } from '@daybreak/llm';

export const PLAN_JOB = 'plan.apply';

/**
 * A staged screenshot's bytes, checked against the SHA-256 it is named by,
 * so the file uploaded is exactly the one in the approved plan.
 */
async function readStaged(stagedId: string): Promise<Buffer> {
  const dir = process.env.DAYBREAK_STAGING_DIR;
  if (!dir || !/^[0-9a-f]{64}$/.test(stagedId))
    throw appError(
      'NOT_FOUND',
      'The screenshot file for this step is missing. Draft the plan again.',
    );
  const bytes = await readFile(join(dir, stagedId)).catch(() => null);
  if (!bytes || createHash('sha256').update(bytes).digest('hex') !== stagedId)
    throw appError(
      'NOT_FOUND',
      'The screenshot file for this step is missing or changed. Draft the plan again.',
    );
  return bytes;
}
const PlayBasePlanStep = z.object({ productId: z.string(), basePlanId: z.string() });
const PlaySubscriptionStep = PlayBasePlanStep.extend({
  billingPeriod: z.string().regex(/^P\d+[DWMY]$/),
  languageCode: z.string(),
  title: z.string(),
  description: z.string(),
  usdPrice: z.string().regex(/^\d+\.\d{2}$/),
  overrides: z.array(z.object({ region: z.string(), price: z.string() })),
});
const PlayTrialStep = PlayBasePlanStep.extend({
  offerId: z.string(),
  duration: z.string().regex(/^P\d+[DWMY]$/),
});

const AscPriceStep = z.object({
  productId: z.string(),
  usdPrice: z.string().regex(/^\d+\.\d{2}$/),
  startDate: z.string().nullable(),
});
const PlayPriceStep = z.object({
  productId: z.string(),
  basePlanId: z.string(),
  usdPrice: z.string().regex(/^\d+\.\d{2}$/),
});
const PlayListingStep = z.object({
  language: z.string(),
  field: z.enum(['title', 'shortDescription', 'fullDescription']),
  before: z.string(),
  after: z.string(),
});
const PhasedStep = z.object({
  versionString: z.string(),
  state: z.enum(['ACTIVE', 'PAUSED', 'COMPLETE']),
});
const PlayRolloutStep = z.object({
  track: z.string(),
  versionCodes: z.array(z.string()).min(1),
  target: z.discriminatedUnion('status', [
    z.object({ status: z.literal('halted') }),
    z.object({ status: z.literal('inProgress'), userFraction: z.number().gt(0).lt(1) }),
    z.object({ status: z.literal('completed') }),
  ]),
});

export const planKey = (planId: string) => `plan.apply:${planId}`;

/**
 * Apply one approved plan. The App Store key is fetched from main for this
 * run only. Executors are the "ensure" calls, so a retry never duplicates.
 */
export async function runPlan(
  planId: string,
  deps: {
    plans: PlanRepoImpl;
    app: (id: string) => App | null;
    testCommand: (appId: string) => TestCommand | null;
    /** Runs approved one-step command plans (ADR 0022). */
    commands?: Pick<CommandRuns, 'runStep' | 'buildAndUpload'>;
    /** Saves approved command setup (ADR 0025). */
    setup?: CommandSetupDeps;
    audit: AuditLog;
    secret(credentialId: string): Promise<WorkerRequests['secret.forCredential']['result']>;
    emit(e: AppEvent): void;
    recordReply(reviewId: string, body: string): void;
    validateReply(reviewId: string, sourceKey?: string, version?: number, planId?: string): void;
  },
) {
  const plan = deps.plans.get(planId);
  if (!plan) return;
  const app = deps.app(plan.appId);
  if (!app) throw appError('NOT_FOUND', 'This app was removed from Daybreak.');

  // Store clients are built on first use, so a plan only needs the keys for
  // the stores it actually touches. Secrets live only for this run.
  let asc: ReturnType<typeof createAscClient> | null = null;
  const ascHttp = async () => {
    if (asc) return asc;
    if (!app.ascCredentialId || !app.ascAppId)
      throw appError('NOT_FOUND', 'This app is not connected to App Store Connect.');
    const s = await deps.secret(app.ascCredentialId);
    const { issuerId, keyId } = s.meta;
    if (s.kind !== 'asc' || !issuerId || !keyId)
      throw appError('NOT_FOUND', 'The App Store key is incomplete. Add it again.');
    asc = createAscClient({ issuerId, keyId, privateKey: s.secret });
    return asc;
  };
  let play: ReturnType<typeof createPlayClient> | null = null;
  const playClient = async () => {
    if (play) return play;
    if (!app.playCredentialId)
      throw appError('NOT_FOUND', 'This app is not connected to Google Play.');
    const s = await deps.secret(app.playCredentialId);
    if (s.kind !== 'play')
      throw appError('NOT_FOUND', 'The Google Play key is incomplete. Add it again.');
    play = createPlayClient(parseServiceAccount(s.secret));
    return play;
  };
  const ascAppId = app.ascAppId ?? '';
  const withPlay =
    (
      fn: (http: ReturnType<typeof createPlayClient>, pkg: string, i: unknown) => Promise<unknown>,
    ): StepExecutor =>
    async (i) => {
      if (!app.packageName)
        throw appError('NOT_FOUND', 'This app has no Google Play package name.');
      return fn(await playClient(), app.packageName, i);
    };
  // Executors written for a ready client: wrap them so the client is fetched lazily.
  const withAsc =
    (
      fn: (http: ReturnType<typeof createAscClient>, i: unknown) => Promise<unknown>,
    ): StepExecutor =>
    async (i) =>
      fn(await ascHttp(), i);

  // Inputs were validated when the plan was drafted; each executor re-checks
  // the store before writing.
  const as = <T>(i: unknown) => i as T;
  const executors: Record<string, StepExecutor> = {
    ...githubExecutors(),
    ...pullRequestExecutors(app.repoPath),
    ...shipExecutors({
      ascAppId,
      asc: ascHttp,
      play: async () => {
        if (!app.packageName)
          throw appError('NOT_FOUND', 'This app has no Google Play package name.');
        return { http: await playClient(), pkg: app.packageName };
      },
      stepResult: (id) => deps.plans.get(planId)?.steps.find((x) => x.id === id)?.result,
    }),
    ...localizationExecutors(withAsc),
    ...offerExecutors(withAsc, ascAppId),
    ...storePageExecutors(withAsc, ascAppId),
    [COMMAND_STEP]: (i, ctx) => {
      if (!deps.commands) throw appError('UNAVAILABLE', 'Commands can’t run here.');
      // The step id is the run id, so the chat card follows this run's output.
      return deps.commands.runStep(app.id, ctx.idempotencyKey, i);
    },
    [BUILD_UPLOAD_STEP]: async (i, ctx) => {
      if (!deps.commands) throw appError('UNAVAILABLE', 'Builds can’t run here.');
      const step = BuildUploadStepSchema.parse(i);
      return deps.commands.buildAndUpload(
        app.id,
        ctx.idempotencyKey,
        step,
        async (file, signal) => {
          if (step.store === 'app_store') {
            if (!app.ascCredentialId)
              throw appError('NOT_FOUND', 'This app is not connected to App Store Connect.');
            return uploadIpa(file, await deps.secret(app.ascCredentialId), {
              path: await effectivePath(),
              signal,
            });
          }
          if (!app.playCredentialId || !app.packageName)
            throw appError('NOT_FOUND', 'This app is not connected to Google Play.');
          return uploadAab(
            file,
            await deps.secret(app.playCredentialId),
            app.packageName,
            step.notes,
          );
        },
      );
    },
    ...repoFixExecutors({
      appId: app.id,
      repoPath: app.repoPath,
      worktreeRoot: process.env.DAYBREAK_WORKTREE_DIR,
      testCommand: () => deps.testCommand(app.id),
      testEnv: async () => testEnv(await effectivePath()),
    }),
    ...repoChangesExecutors({
      appId: app.id,
      repoPath: app.repoPath,
      worktreeRoot: process.env.DAYBREAK_WORKTREE_DIR,
    }),
    ...commandSetupExecutors(app.id, deps.setup),
    [ASC_STEP.group]: withAsc((http, i) =>
      ensureGroup(
        http,
        ascAppId,
        as<{ referenceName: string; displayName: string; locale: string }>(i),
      ),
    ),
    [ASC_STEP.subscription]: withAsc((http, i) =>
      ensureSubscription(
        http,
        ascAppId,
        as<{
          groupReferenceName: string;
          productId: string;
          name: string;
          period: Period;
          level: number;
          familySharable: boolean;
          displayName: string;
          description: string;
          locale: string;
        }>(i),
      ),
    ),
    [ASC_STEP.availability]: withAsc((http, i) =>
      ensureAvailability(http, ascAppId, as<{ productId: string }>(i)),
    ),
    [ASC_STEP.price]: withAsc((http, i) =>
      ensurePrice(
        http,
        ascAppId,
        as<{
          productId: string;
          usdPrice: string;
          overrides?: { territory: string; price: string }[];
        }>(i),
      ),
    ),
    [ASC_STEP.trial]: withAsc((http, i) =>
      ensureIntroOffer(
        http,
        ascAppId,
        as<{ productId: string; duration: OfferDuration; periods: number }>(i),
      ),
    ),
    [ROLLOUT_STEP.appStore]: withAsc((http, i) =>
      ensurePhasedReleaseState(http, ascAppId, PhasedStep.parse(i)),
    ),
    [ROLLOUT_STEP.googlePlay]: withPlay((http, pkg, i) =>
      ensurePlayRollout(http, pkg, PlayRolloutStep.parse(i)),
    ),
    [PRICE_STEP.appStore]: withAsc((http, i) =>
      changePriceForNewSubscribers(http, ascAppId, AscPriceStep.parse(i)),
    ),
    [PRICE_STEP.googlePlay]: withPlay((http, pkg, i) =>
      changePlayPriceForNewSubscribers(http, pkg, PlayPriceStep.parse(i)),
    ),
    [PLAY_LISTING_STEP]: withPlay((http, pkg, i) =>
      ensurePlayListingField(http, pkg, PlayListingStep.parse(i)),
    ),
    [PLAY_STEP.subscription]: withPlay((http, pkg, i) =>
      ensurePlaySubscription(http, pkg, PlaySubscriptionStep.parse(i)),
    ),
    [PLAY_STEP.activate]: withPlay((http, pkg, i) =>
      activatePlayBasePlan(http, pkg, PlayBasePlanStep.parse(i)),
    ),
    [PLAY_STEP.trial]: withPlay((http, pkg, i) =>
      ensurePlayTrial(http, pkg, PlayTrialStep.parse(i)),
    ),
    [BUILD_STEP.compliance]: withAsc((http, i) =>
      setExportCompliance(http, as<{ buildId: string; usesNonExemptEncryption: boolean }>(i)),
    ),
    [BUILD_STEP.whatToTest]: withAsc((http, i) =>
      setWhatToTest(
        http,
        as<{ buildId: string; locale: string; before: string | null; after: string }>(i),
      ),
    ),
    [BUILD_STEP.group]: withAsc((http, i) =>
      addBuildToGroup(http, as<{ groupId: string; buildId: string }>(i)),
    ),
    [BUILD_STEP.betaReview]: withAsc((http, i) =>
      submitBetaReview(http, as<{ buildId: string }>(i)),
    ),
    [BUILD_STEP.attach]: withAsc((http, i) =>
      attachBuild(
        http,
        as<{ versionId: string; buildId: string; expectedCurrentBuildId: string | null }>(i),
      ),
    ),
    [APP_INFO_STEP]: withAsc((http, i) => updateAppStoreSettings(http, ascAppId, i)),
    [AGE_RATING_STEP]: withAsc((http, i) => updateAppStoreSettings(http, ascAppId, i)),
    [SHOT_STEP.upload]: withAsc(async (http, i) => {
      const input = as<{
        localizationId: string;
        displayType: string;
        stagedId: string;
        fileName: string;
        md5: string;
      }>(i);
      return uploadScreenshot(http, input, await readStaged(input.stagedId));
    }),
    [SHOT_STEP.order]: withAsc((http, i) =>
      orderScreenshots(
        http,
        as<{
          localizationId: string;
          displayType: string;
          order: ({ id: string } | { md5: string })[];
        }>(i),
      ),
    ),
    [SHOT_STEP.remove]: withAsc((http, i) =>
      deleteScreenshot(http, as<{ screenshotId: string }>(i)),
    ),
    [ASO_STEP.enableAnalytics]: withAsc((http, i) =>
      enableAnalytics(http, as<{ ascAppId: string }>(i)),
    ),
    [LISTING_STEP]: withAsc((http, i) =>
      updateListingField(
        http,
        as<{
          target: 'version' | 'info';
          localizationId: string;
          field: ListingField;
          before: string | null;
          after: string;
        }>(i),
      ),
    ),
    // Release steps find the version by its version string when they run, so
    // a plan can create the version and fill it in one go.
    [RELEASE_STEP.version]: withAsc((http, i) =>
      ensureVersion(
        http,
        ascAppId,
        as<{ versionString: string; releaseType?: ReleaseType; copyright?: string }>(i),
      ),
    ),
    [RELEASE_STEP.options]: withAsc((http, i) =>
      setReleaseOptions(
        http,
        ascAppId,
        as<{
          versionString: string;
          releaseType?: ReleaseType;
          copyright?: string;
          phased?: boolean;
        }>(i),
      ),
    ),
    [RELEASE_STEP.attach]: withAsc((http, i) =>
      attachBuildToVersion(
        http,
        ascAppId,
        as<{ versionString: string; buildId: string; expectedCurrentBuildId: string | null }>(i),
      ),
    ),
    [RELEASE_STEP.text]: withAsc((http, i) =>
      setVersionText(
        http,
        ascAppId,
        as<{
          versionString: string;
          locale: string;
          field: VersionTextField;
          before: string | null;
          after: string;
        }>(i),
      ),
    ),
    [RELEASE_STEP.review]: withAsc((http, i) =>
      ensureReviewDetails(http, ascAppId, as<{ versionString: string; details: ReviewDetails }>(i)),
    ),
    [RELEASE_STEP.submit]: withAsc((http, i) =>
      submitForReview(http, ascAppId, as<{ versionString: string }>(i)),
    ),
    // Replies go to whichever store the review came from; posting marks the
    // review replied and keeps the text as a tone example.
    [REPLY_STEP]: async (i) => {
      const r = z
        .object({
          reviewId: z.string().uuid(),
          store: z.enum(['app_store', 'google_play']),
          storeReviewId: z.string(),
          packageName: z.string().nullable(),
          body: z.string().min(1),
          sourceKey: z.string().optional(),
          draftVersion: z.number().int().positive().optional(),
        })
        .parse(i);
      deps.validateReply(r.reviewId, r.sourceKey, r.draftVersion, planId);
      const result =
        r.store === 'app_store'
          ? await replyToAscReview(await ascHttp(), {
              storeReviewId: r.storeReviewId,
              body: r.body,
            })
          : await replyToPlayReview(await playClient(), {
              packageName: r.packageName ?? '',
              reviewId: r.storeReviewId,
              body: r.body,
            });
      deps.recordReply(r.reviewId, r.body);
      return result;
    },
  };

  // Tell the UI after every step so progress is live.
  const repo = {
    get: deps.plans.get,
    setStatus: (id: string, status: Parameters<PlanRepoImpl['setStatus']>[1]) => {
      deps.plans.setStatus(id, status);
      deps.emit({ type: 'plans.changed', planId: id });
    },
    markStep: (
      stepId: string,
      status: Parameters<PlanRepoImpl['markStep']>[1],
      detail?: unknown,
    ) => {
      deps.plans.markStep(stepId, status, detail);
      deps.emit({ type: 'plans.changed', planId });
    },
  };

  return applyPlan(planId, {
    plans: repo,
    executors,
    audit: deps.audit,
    clock: { now: Date.now },
    confirmedDestructive: new Set(plan.confirmedDestructive),
  });
}
