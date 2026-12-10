import { z } from 'zod';
import { SyncSourceSchema, ErrorCodeSchema } from '@daybreak/contracts';
import { recordSyncHealth } from './sync-health';
import { readActivity } from './activity';
import { createActivityRepo } from '@daybreak/db';
import { removeAppData } from '@daybreak/db';
import { makeReadReleaseImpact, releaseCandidates } from './release-impact';
import { DRAFTS_JOB, DRAFTS_KEY, prepareBriefDrafts, withPrepared } from './overnight-drafts';
import {
  CRASH_JOB,
  crashCredentials,
  crashKey,
  crashList,
  crashOverview,
  crashRef,
  syncCrashes,
} from './crash-sync';
// utilityProcess: the only process that writes SQLite. Runs syncs, LLM calls
// and plan execution. Never touches windows (AGENTS.md §3).
import { randomUUID } from 'node:crypto';
import { AppSettingsSchema, contract, DEFAULT_SETTINGS, syncIsDue } from '@daybreak/contracts';
import { appError, toAppError } from '@daybreak/core';
import {
  createAppRepo,
  createCredentialRepo,
  createSettingsRepo,
  createSalesRepo,
  createReleaseImpactRepo,
  createCrashRepo,
  createPlanRepo,
  createAuditLog,
  createAuditReader,
  createAsoRepo,
  createMemoryRepo,
  createTestCommandRepo,
  createAppCommandRepo,
  enqueueJob,
  activeJobKeys,
  reviewBrief,
  reviewStats,
  createChatRepo,
  createReviewAdmin,
  createReviewWorkRepo,
  createReviewRepo,
  openDatabase,
  reclaimExpiredLeases,
} from '@daybreak/db';
import type {
  InternalChannel,
  MainToWorker,
  WorkerChannel,
  WorkerRequestMethod,
  WorkerRequests,
  WorkerToMain,
} from '../shared/worker-protocol';
import { dueForSync, hasStores, SYNC_JOB, syncAppReviews, syncKey, syncState } from './review-sync';
import { makeReviewModel } from './review-model';
import { makeReviewWorkflow, REVIEW_ANALYSIS_JOB, analysisKey } from './review-workflow';
import { makeJobLoop } from './job-loop';
import { makeAgentChat } from './agent-chat';
import { memoryHandlers, memoryPromptBlock } from './memory';
import { testCommandHandlers } from './test-commands';
import { makeCommandRuns } from './command-runs';
import { claimRolloutAlarm } from './rollout-alarms';
import { testEnv } from './test-runner';
import { effectivePath } from '@daybreak/llm';
import { PLAN_JOB, planKey, runPlan } from './plan-apply';
import { briefDue, briefRules, latestBrief, refreshBrief, setBriefRules } from './daily-brief';
import { addGrantedFolder, grantedFolders, revokeGrantedFolder } from './granted-folders';
import { currentRejections, markDrafted, recordStoreStatus } from './store-status';
import { readImpact } from './aso-impact';
import { setAppRepo } from './app-repo';
import { appliedChanges, latestRecap, recapDue, refreshRecap } from './weekly-recap';
import { buildListingRevertPlan } from '@daybreak/agent';
import {
  ASO_JOB,
  asoApps,
  asoKey,
  readFunnel,
  readKeywords,
  setTrackedKeywords,
  syncAso,
} from './aso-sync';
import { asoOverview, briefAsoAlerts, ideasFor } from './aso-insights';
import { territoryTotals } from './aso-territories';
import { makeSchedules } from './scheduled-prompts';
import { makeReleaseBuilds } from './release-builds';
import { competitorChanges, competitorWatchDue, watchCompetitors } from './competitor-watch';
import {
  SALES_JOB,
  salesCredentials,
  salesKey,
  salesOverview,
  salesSummary,
  syncSales,
} from './sales-sync';
import type { AppEvent, Plan } from '@daybreak/contracts';

const port = process.parentPort;
const send = (m: WorkerToMain) => port.postMessage(m);
const WORKER_ID = `worker-${randomUUID().slice(0, 8)}`;
const SCHEDULE_EVERY_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 30_000;

/** Job handlers by type. Syncs and briefs register here as they land. */
const jobHandlers: Record<string, (payload: unknown) => Promise<void>> = {};

async function main() {
  const dbPath = process.env.DAYBREAK_DB_PATH;
  if (!dbPath) throw new Error('DAYBREAK_DB_PATH is not set');

  const { db, applied, backupPath } = await openDatabase(dbPath);
  if (applied.length) console.info(`[worker] migrations applied: ${applied.join(', ')}`);
  if (backupPath) console.info(`[worker] backup written to ${backupPath}`);
  reclaimExpiredLeases(db);

  const apps = createAppRepo(db);
  const testCommands = createTestCommandRepo(db);
  const appCommands = createAppCommandRepo(db);
  const reviews = createReviewRepo(db);
  const credentials = createCredentialRepo(db);
  const settings = createSettingsRepo(db);
  const activity = createActivityRepo(db);
  const activityData = () =>
    readActivity({ apps: apps.list(), credentials: credentials.list(), settings, jobs: activity });
  const plans = createPlanRepo(db);
  const audit = createAuditLog(db);
  const schedules = makeSchedules({
    settings,
    apps,
    overBudget: () => {
      const v = settingsView();
      return v.monthlyCapMicros > 0 && v.spentMicros >= v.monthlyCapMicros;
    },
  });
  const commandRuns = makeCommandRuns({
    app: (id) => apps.get(id),
    commands: appCommands,
    audit,
    worktreeRoot: process.env.DAYBREAK_WORKTREE_DIR,
    env: async () => testEnv(await effectivePath()),
    emit: (event) => send({ kind: 'event', event }),
    testCommand: (appId) => testCommands.get(appId),
  });
  const chats = createChatRepo(db);
  const reviewAdmin = createReviewAdmin(db);
  const sales = createSalesRepo(db);
  const currentSettings = () => settings.get('app', AppSettingsSchema) ?? DEFAULT_SETTINGS;
  const settingsView = () => {
    const d = new Date();
    const monthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    return { ...currentSettings(), spentMicros: settings.spentSince(monthStart), monthStart };
  };

  // Requests to main (only main can decrypt secrets).
  let nextRequest = 1;
  const pendingRequests = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: unknown) => void }
  >();
  function request<M extends WorkerRequestMethod>(
    method: M,
    params: WorkerRequests[M]['params'],
  ): Promise<WorkerRequests[M]['result']> {
    const id = nextRequest++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingRequests.delete(id);
        reject(new Error(`${method} timed out`));
      }, REQUEST_TIMEOUT_MS);
      pendingRequests.set(id, {
        resolve: (v) => (clearTimeout(timer), resolve(v as WorkerRequests[M]['result'])),
        reject: (e) => (clearTimeout(timer), reject(e)),
      });
      send({ kind: 'request', id, method, params });
    });
  }

  const queueSync = (appId: string, runAt = Date.now()) =>
    enqueueJob(db, {
      type: SYNC_JOB,
      payload: { appId },
      dedupeKey: syncKey(appId),
      runAt,
      priority: 50,
    });

  const queueSales = (credentialId: string, runAt = Date.now()) =>
    enqueueJob(db, {
      type: SALES_JOB,
      payload: { credentialId },
      dedupeKey: salesKey(credentialId),
      runAt,
      priority: 60,
      maxAttempts: 1,
    });
  const queueCrashes = (credentialId: string, runAt = Date.now()) =>
    enqueueJob(db, {
      type: CRASH_JOB,
      payload: { credentialId },
      dedupeKey: crashKey(credentialId),
      runAt,
      priority: 55,
      maxAttempts: 1,
    });
  const salesDeps = {
    apps,
    credentials,
    sales,
    settings,
    secret: (credentialId: string) => request('secret.forCredential', { credentialId }),
    emit: (event: AppEvent) => send({ kind: 'event', event }),
  };

  const crashRepo = createCrashRepo(db);
  const storeDeps = { settings, apps };
  const briefDeps = {
    apps,
    reviews,
    plans,
    sales,
    credentials,
    settings,
    crashes: crashRepo,
    rejections: () => currentRejections(storeDeps),
    asoAlerts: () => briefAsoAlerts({ apps, aso: createAsoRepo(db), settings }),
    competitorChanges: () => competitorChanges({ apps, settings }),
    emit: (event: AppEvent) => send({ kind: 'event', event }),
  };
  const recapDeps = {
    apps,
    reviews,
    plans,
    sales,
    settings,
    audit: createAuditReader(db),
    emit: (event: AppEvent) => send({ kind: 'event', event }),
  };

  const asoDeps = {
    apps,
    aso: createAsoRepo(db),
    settings,
    secret: salesDeps.secret,
    emit: salesDeps.emit,
  };
  const queueAso = (appId: string, force = false) => {
    enqueueJob(db, {
      type: ASO_JOB,
      payload: { appId, force },
      dedupeKey: asoKey(appId),
      priority: 65,
      maxAttempts: 1,
    });
    wake();
  };
  jobHandlers[ASO_JOB] = async (payload) => {
    const { appId, force } = payload as { appId: string; force?: boolean };
    await syncAso(appId, asoDeps, force ?? false);
  };

  const queuePlan = (plan: Plan) => {
    enqueueJob(db, {
      type: PLAN_JOB,
      payload: { planId: plan.id },
      dedupeKey: planKey(plan.id),
      priority: 10,
      maxAttempts: 1,
    });
    send({ kind: 'event', event: { type: 'plans.changed', planId: plan.id } });
    wake();
    return plan;
  };

  const work = createReviewWorkRepo(db);
  const reviewWorkflow = makeReviewWorkflow({
    work,
    plans,
    apps,
    settings,
    model: makeReviewModel(settings, () => reviewWorkflow.preferences()),
    emit: (event) => send({ kind: 'event', event }),
    queue: (appId, manual) => {
      enqueueJob(db, {
        type: REVIEW_ANALYSIS_JOB,
        payload: { appId, manual },
        dedupeKey: `${analysisKey(appId)}${manual ? ':manual' : ''}`,
        priority: 80,
        maxAttempts: 1,
      });
      wake();
    },
  });
  jobHandlers[REVIEW_ANALYSIS_JOB] = (payload) => reviewWorkflow.runAnalysis(payload);
  const queueDrafts = () => {
    enqueueJob(db, {
      type: DRAFTS_JOB,
      payload: {},
      dedupeKey: DRAFTS_KEY,
      priority: 70,
      maxAttempts: 1,
    });
    wake();
  };
  jobHandlers[DRAFTS_JOB] = () =>
    prepareBriefDrafts({
      settings,
      reviews,
      workflow: reviewWorkflow,
      emit: (event) => send({ kind: 'event', event }),
    });

  const releaseBuildHandlers = makeReleaseBuilds({ settings, app: (id) => apps.get(id) });
  jobHandlers[PLAN_JOB] = async (payload) => {
    const { planId } = payload as { planId: string };
    try {
      await runPlan(planId, {
        plans,
        app: (id) => apps.get(id),
        testCommand: (appId) => testCommands.get(appId),
        commands: commandRuns,
        setup: {
          listCommands: (appId) => appCommands.list(appId),
          saveCommand: (appId, id, draft) => appCommands.save(appId, id, draft),
          setTestCommand: (appId, testCommand) => testCommands.set(appId, testCommand),
          setReleaseBuild: (appId, store, build) =>
            releaseBuildHandlers['apps.setReleaseBuild']({ appId, store, build }),
        },
        audit,
        secret: (credentialId) => request('secret.forCredential', { credentialId }),
        emit: (event) => send({ kind: 'event', event }),
        validateReply: (reviewId, sourceKey, version, planId) => {
          work.validateReply(reviewId, sourceKey, version, planId);
        },
        recordReply: (reviewId, body) => {
          reviewAdmin.recordReply(reviewId, body, null);
          send({
            kind: 'event',
            event: {
              type: 'reviews.synced',
              appId: plans.get(planId)?.appId ?? '',
              added: 0,
              failed: false,
            },
          });
        },
      });
      const ran = plans.get(planId);
      // Analytics just turned on: look for Apple's first reports right away.
      if (ran?.kind === 'analytics' && ran.status === 'succeeded') queueAso(ran.appId, true);
    } catch (err) {
      // Could not even start (no key, app unlinked): record it on the plan.
      const plan = plans.get(planId);
      const first = plan?.steps.find((s) => s.status === 'pending' || s.status === 'running');
      if (first) plans.markStep(first.id, 'failed', toAppError(err));
      plans.setStatus(planId, 'failed');
      send({ kind: 'event', event: { type: 'plans.changed', planId } });
    }
  };

  jobHandlers[SYNC_JOB] = async (payload) => {
    const { appId } = payload as { appId: string };
    const app = apps.get(appId);
    if (!app || !hasStores(app)) return;
    send({ kind: 'event', event: { type: 'reviews.syncing', appId } });
    const result = await syncAppReviews(app, {
      reviews,
      settings,
      secret: (credentialId) => request('secret.forCredential', { credentialId }),
    });
    reviewWorkflow.queueAfterSync(appId);
    if (result.errors.length) console.warn(`[worker] review sync for ${app.name}:`, result.errors);
    send({
      kind: 'event',
      event: {
        type: 'reviews.synced',
        appId,
        added: result.added,
        failed: result.errors.length > 0,
      },
    });
  };

  const crashDeps = {
    apps,
    credentials,
    crashes: crashRepo,
    settings,
    secret: salesDeps.secret,
    emit: salesDeps.emit,
  };
  jobHandlers[CRASH_JOB] = async (payload) => {
    const { credentialId } = payload as { credentialId: string };
    await syncCrashes(credentialId, crashDeps);
  };

  jobHandlers[SALES_JOB] = async (payload) => {
    const { credentialId } = payload as { credentialId: string };
    await syncSales(credentialId, salesDeps);
  };

  const memory = createMemoryRepo(db);
  const agent = makeAgentChat(
    (event) => send({ kind: 'event', event }),
    currentSettings,
    () => memoryPromptBlock(memory.list(), apps.list()),
  );

  const handlers: { [C in WorkerChannel | InternalChannel]: (input: unknown) => unknown } = {
    'activity.data': () => activityData(),
    'activity.record': (raw) => {
      const input = z
        .object({
          source: SyncSourceSchema,
          scopeId: z.string().min(1),
          errorCode: ErrorCodeSchema.nullable(),
        })
        .parse(raw);
      recordSyncHealth(settings, input.source, input.scopeId, input.errorCode);
      return { ok: true };
    },
    'activity.retry': (raw) => {
      const { jobId } = contract['activity.retry'].input.parse(raw);
      if (!activityData().jobs.some((job) => job.id === jobId && job.canRetry))
        throw appError('FORBIDDEN', 'This task cannot be retried here.');
      const id = activity.retry(jobId);
      wake();
      return { jobId: id };
    },
    'activity.check': (raw) => {
      const input = contract['activity.check'].input.parse(raw);
      const connection = activityData().connections.find(
        (c) => c.source === input.source && c.scopeId === input.scopeId && c.canCheck,
      );
      if (!connection)
        throw appError('INVALID_INPUT', 'Complete this connection’s setup before checking.');
      const id =
        input.source === 'reviews'
          ? queueSync(input.scopeId)
          : input.source === 'sales'
            ? queueSales(input.scopeId)
            : input.source === 'crashes'
              ? queueCrashes(input.scopeId)
              : enqueueJob(db, {
                  type: ASO_JOB,
                  payload: { appId: input.scopeId, force: true },
                  dedupeKey: asoKey(input.scopeId),
                  maxAttempts: 1,
                });
      wake();
      return { jobId: id };
    },
    'apps.list': () => apps.list(),
    'apps.remove': (raw) => {
      const { appId } = contract['apps.remove'].input.parse(raw);
      removeAppData(db, appId);
      send({ kind: 'event', event: { type: 'apps.changed' } });
      return { removed: true };
    },
    'apps.setRepo': async (raw) => {
      const saved = await setAppRepo(apps, contract['apps.setRepo'].input.parse(raw));
      send({ kind: 'event', event: { type: 'apps.changed' } });
      return saved;
    },
    'apps.create': (raw) => {
      const created = apps.create(contract['apps.create'].input.parse(raw));
      send({ kind: 'event', event: { type: 'apps.changed' } });
      if (hasStores(created)) {
        queueSync(created.id);
        wake();
      }
      return created;
    },
    ...reviewWorkflow.handlers,
    'reviews.list': (raw) => {
      const q = contract['reviews.list'].input.parse(raw);
      return reviews.list({ ...q, limit: 50 });
    },
    'reviews.sync': (raw) => {
      const { appId } = contract['reviews.sync'].input.parse(raw);
      const targets = (appId ? [apps.get(appId)] : apps.list()).filter(
        (a): a is NonNullable<typeof a> => Boolean(a && hasStores(a)),
      );
      for (const a of targets) queueSync(a.id);
      wake();
      return { queued: targets.length };
    },
    'reviews.syncState': () => {
      const active = activeJobKeys(db);
      return apps.list().map((a) => syncState(a, settings, active.has(syncKey(a.id))));
    },
    'reviews.byIds': (raw) => reviewAdmin.byIds((raw as { ids: string[] }).ids),
    'chat.list': () => chats.list(),
    'chat.get': (raw) => chats.get(contract['chat.get'].input.parse(raw).threadId),
    'chat.save': (raw) => {
      const q = contract['chat.save'].input.parse(raw);
      chats.save(q.thread, q.messages);
      return { ok: true };
    },
    'chat.delete': (raw) => {
      chats.delete(contract['chat.delete'].input.parse(raw).threadId);
      return { ok: true };
    },
    'reviews.stats': (raw) => reviewStats(db, contract['reviews.stats'].input.parse(raw).appId),
    'plans.list': (raw) => plans.list(contract['plans.list'].input.parse(raw)),
    'plans.get': (raw) => {
      const p = plans.get(contract['plans.get'].input.parse(raw).planId);
      if (!p) throw new Error('Plan not found');
      return p;
    },
    'plans.setSkipped': (raw) => {
      const q = contract['plans.setSkipped'].input.parse(raw);
      const p = plans.setSkipped(q.planId, q.stepIds);
      send({ kind: 'event', event: { type: 'plans.changed', planId: p.id } });
      return p;
    },
    'sales.summary': (raw) => {
      const q = contract['sales.summary'].input.parse(raw);
      return salesSummary(q.appId, q.days, salesDeps, q.store);
    },
    'release.impact': makeReadReleaseImpact({
      ...salesDeps,
      reviewImpact: createReleaseImpactRepo(db),
    }),
    'crashes.get': (raw) => crashRef(raw, crashDeps),
    'crashes.all': () => crashOverview(crashDeps),
    'crashes.list': (raw) => crashList(contract['crashes.list'].input.parse(raw).appId, crashDeps),
    'crashes.sync': (raw) => {
      const { appId } = contract['crashes.sync'].input.parse(raw);
      const ids = crashCredentials(crashDeps, appId);
      for (const id of ids) queueCrashes(id);
      wake();
      return { queued: ids.length };
    },
    'release.candidates': (raw) =>
      releaseCandidates(contract['release.candidates'].input.parse(raw), {
        sales: salesDeps.sales,
        reviewImpact: createReleaseImpactRepo(db),
      }),
    'sales.overview': () => salesOverview(salesDeps),
    'sales.sync': (raw) => {
      const { appId } = contract['sales.sync'].input.parse(raw);
      const scope = appId ? apps.list().filter((a) => a.id === appId) : apps.list();
      const ids = salesCredentials(scope, credentials.get);
      for (const id of ids) queueSales(id);
      wake();
      return { queued: ids.length };
    },
    'credentials.setPlayReports': (raw) => {
      const q = contract['credentials.setPlayReports'].input.parse(raw);
      const c = credentials.get(q.credentialId);
      if (c?.kind !== 'play')
        throw appError('NOT_FOUND', 'Reports buckets belong to Google Play keys.');
      const rest = Object.fromEntries(
        Object.entries(c.meta).filter(([k]) => k !== 'reportsBucket'),
      );
      const saved = credentials.save({
        ...c,
        meta: q.bucket ? { ...rest, reportsBucket: q.bucket } : rest,
      });
      send({ kind: 'event', event: { type: 'apps.changed' } });
      if (q.bucket) {
        queueSales(saved.id);
        wake();
      }
      return {
        id: saved.id,
        kind: saved.kind,
        label: saved.label,
        last4: saved.last4,
        detail: saved.detail,
        addedAt: saved.addedAt,
        vendorNumber: saved.vendorNumber,
        reportsBucket: saved.reportsBucket,
      };
    },
    'credentials.setVendorNumber': (raw) => {
      const q = contract['credentials.setVendorNumber'].input.parse(raw);
      const c = credentials.get(q.credentialId);
      if (c?.kind !== 'asc')
        throw appError('NOT_FOUND', 'Vendor numbers belong to App Store Connect keys.');
      const rest = Object.fromEntries(Object.entries(c.meta).filter(([k]) => k !== 'vendorNumber'));
      const saved = credentials.save({
        ...c,
        meta: q.vendorNumber ? { ...rest, vendorNumber: q.vendorNumber } : rest,
      });
      send({ kind: 'event', event: { type: 'apps.changed' } });
      if (q.vendorNumber) {
        queueSales(saved.id);
        wake();
      }
      return {
        id: saved.id,
        kind: saved.kind,
        label: saved.label,
        last4: saved.last4,
        detail: saved.detail,
        addedAt: saved.addedAt,
        vendorNumber: saved.vendorNumber,
        reportsBucket: saved.reportsBucket,
      };
    },
    'brief.daily': () => withPrepared(latestBrief(briefDeps), settings, plans),
    'brief.refresh': () => withPrepared(refreshBrief(briefDeps, false), settings, plans),
    'brief.prepareDrafts': () => {
      queueDrafts();
      return { queued: true };
    },
    'brief.rules': () => briefRules(settings),
    'aso.overview': () => asoOverview(asoDeps),
    'aso.impact': (raw) => {
      const { appId } = contract['aso.impact'].input.parse(raw);
      return readImpact(appId, { ...asoDeps, ...recapDeps });
    },
    // Main-only: keyword ideas, given the listing text main just read.
    'aso.ideas': (raw) => ideasFor(raw, { ...asoDeps, reviews }),
    'aso.territories': (raw) => territoryTotals(raw, asoDeps),
    'aso.funnel': (raw) => {
      const q = contract['aso.funnel'].input.parse(raw);
      return readFunnel(q.appId, q.days, asoDeps);
    },
    'aso.keywords': (raw) => {
      const { appId } = contract['aso.keywords'].input.parse(raw);
      return readKeywords(appId, activeJobKeys(db).has(asoKey(appId)), asoDeps);
    },
    'aso.setKeywords': (raw) => {
      const q = contract['aso.setKeywords'].input.parse(raw);
      setTrackedKeywords(settings, q.appId, { country: q.country, keywords: q.keywords });
      if (q.keywords.length) queueAso(q.appId, true);
      return readKeywords(q.appId, q.keywords.length > 0, asoDeps);
    },
    'aso.sync': (raw) => {
      const { appId } = contract['aso.sync'].input.parse(raw);
      queueAso(appId, true);
      return { queued: true };
    },
    'recap.latest': () => latestRecap(settings),
    'recap.refresh': () => refreshRecap(recapDeps, false),
    'changes.list': (raw) => {
      const q = contract['changes.list'].input.parse(raw);
      return appliedChanges(q.appId, q.days, recapDeps);
    },
    'plans.revert': (raw) => {
      const { planId } = contract['plans.revert'].input.parse(raw);
      const plan = plans.get(planId);
      if (!plan) throw appError('NOT_FOUND', 'Plan not found');
      const undone = appliedChanges(plan.appId, 366, recapDeps).some((c) => c.revertOf === planId);
      if (undone) throw appError('INVALID_INPUT', 'This change was already put back.');
      const p = plans.create(buildListingRevertPlan(plan));
      send({ kind: 'event', event: { type: 'plans.changed', planId: p.id } });
      return p;
    },
    // Main-only: the status watcher's read of App Store Connect.
    'store.recordStatus': (raw) => {
      const before = JSON.stringify(currentRejections(storeDeps));
      const transitions = recordStoreStatus(raw, storeDeps);
      // A new rejection goes straight to the top of the brief; a fixed one leaves it.
      if (JSON.stringify(currentRejections(storeDeps)) !== before) refreshBrief(briefDeps, false);
      return transitions;
    },
    'store.markDrafted': (raw) => markDrafted(raw, storeDeps),
    'store.rejections': () => currentRejections(storeDeps),
    'rollouts.claimAlarm': (raw) => claimRolloutAlarm(settings, raw),
    'competitors.changes': (raw) => {
      const { appId } = z.object({ appId: z.string().uuid().optional() }).parse(raw);
      return competitorChanges({ apps, settings }, appId).slice(0, 40);
    },
    'brief.setRules': (raw) => setBriefRules(settings, contract['brief.setRules'].input.parse(raw)),
    'folders.list': () => ({ folders: grantedFolders(settings) }),
    'folders.add': (raw) => addGrantedFolder(settings, raw),
    'folders.revoke': (raw) => revokeGrantedFolder(settings, raw),
    'settings.get': () => settingsView(),
    'settings.update': (raw) => {
      const patch = contract['settings.update'].input.parse(raw);
      const changes = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      settings.set('app', AppSettingsSchema.parse({ ...currentSettings(), ...changes }));
      return settingsView();
    },
    'plans.skipFailed': (raw) => {
      const q = contract['plans.skipFailed'].input.parse(raw);
      const p = plans.skipFailed(q.planId, q.stepId);
      send({ kind: 'event', event: { type: 'plans.changed', planId: p.id } });
      return p;
    },
    'plans.approve': (raw) => {
      const q = contract['plans.approve'].input.parse(raw);
      return queuePlan(plans.approve(q.planId, q.confirmDestructive));
    },
    'plans.retry': (raw) => queuePlan(plans.retry(contract['plans.retry'].input.parse(raw).planId)),
    'plans.discard': (raw) => {
      const p = plans.discard(contract['plans.discard'].input.parse(raw).planId);
      send({ kind: 'event', event: { type: 'plans.changed', planId: p.id } });
      return p;
    },
    // Main-only: save a drafted plan (from an agent proposal).
    'plans.create': (raw) => {
      const p = plans.create(raw as Plan);
      send({ kind: 'event', event: { type: 'plans.changed', planId: p.id } });
      return p;
    },
    'brief.today': () => {
      const b = reviewBrief(db);
      return { hasApps: apps.list().length > 0, hasData: b.totalReviews > 0, ...b };
    },
    ...agent,
    ...memoryHandlers(memory),
    ...testCommandHandlers(testCommands, (id) => apps.get(id) !== null),
    ...commandRuns.handlers,
    ...schedules.handlers,
    ...releaseBuildHandlers,
    ...schedules.internal,
    // Main-only: a listed command the agent asked for, and a finished run's output.
    'commands.runListed': (raw: unknown) => commandRuns.runListed(raw),
    'commands.checkFix': (raw: unknown) => commandRuns.checkFix(raw),
    'commands.listed': (raw: unknown) =>
      appCommands.list(z.object({ appId: z.string().uuid() }).parse(raw).appId),
    'commands.result': (raw: unknown) =>
      commandRuns.result(z.object({ runId: z.string().max(64) }).parse(raw).runId),
    'commands.changes': (raw: unknown) => {
      const q = z.object({ appId: z.string().uuid(), runId: z.string().max(64) }).parse(raw);
      return commandRuns.changes(q.appId, q.runId);
    },
    // Summaries only: secret refs, fingerprints and meta stay out of the renderer.
    'credentials.list': () =>
      credentials
        .list()
        .map(({ id, kind, label, last4, detail, addedAt, vendorNumber, reportsBucket }) => ({
          id,
          kind,
          label,
          last4,
          detail,
          addedAt,
          vendorNumber,
          reportsBucket,
        })),
    'credentials.get': (raw) => credentials.get((raw as { id: string }).id),
    'credentials.findByFingerprint': (raw) => {
      const q = raw as {
        kind: 'asc' | 'play' | 'revenuecat' | 'sentry' | 'apple_ads';
        fingerprint: string;
      };
      return credentials.findByFingerprint(q.kind, q.fingerprint);
    },
    'credentials.all': () => credentials.list(),
    'credentials.save': (raw) => {
      const c = raw as Parameters<typeof credentials.save>[0];
      // Re-adding a key (new file, same key) keeps the vendor number set in Settings.
      const prev = credentials.get(c.id)?.meta ?? {};
      const kept = Object.fromEntries(
        (['vendorNumber', 'reportsBucket'] as const).flatMap((k) =>
          prev[k] && !c.meta[k] ? [[k, prev[k]]] : [],
        ),
      );
      return credentials.save({ ...c, meta: { ...c.meta, ...kept } });
    },
  };

  port.on('message', async (e: { data: MainToWorker }) => {
    const msg = e.data;
    if (msg.kind === 'response') {
      const p = pendingRequests.get(msg.id);
      pendingRequests.delete(msg.id);
      if (msg.ok) p?.resolve(msg.data);
      else p?.reject(Object.assign(new Error(msg.error.message), { code: msg.error.code }));
      return;
    }
    if (msg.kind !== 'call') return;
    try {
      const data = (await handlers[msg.channel](msg.input)) as never;
      send({ kind: 'reply', id: msg.id, ok: true, data });
    } catch (err) {
      console.error(`[worker] ${msg.channel} failed`, err);
      send({ kind: 'reply', id: msg.id, ok: false, error: toAppError(err) });
    }
  });

  const { wake } = makeJobLoop({
    db,
    workerId: WORKER_ID,
    handlers: jobHandlers,
    afterComplete: (job) => {
      if (job.type === REVIEW_ANALYSIS_JOB) reviewWorkflow.afterAnalysis(job.payloadJson);
    },
  });

  let lastSalesSchedule = 0;
  let lastCrashSchedule = 0;
  let lastAsoSchedule = 0;
  // Hourly review sync for every linked app (deduped per app).
  function schedule() {
    const preferences = currentSettings();
    for (const a of dueForSync(apps.list(), settings)) queueSync(a.id);
    // The morning brief, once a day after the chosen hour.
    try {
      if (briefDue(briefDeps)) {
        refreshBrief(briefDeps, true);
        // The morning's replies get drafted right after the brief that asks for them.
        queueDrafts();
      }
    } catch (err) {
      console.warn('[worker] could not write the brief', err);
    }
    try {
      if (recapDue(recapDeps)) refreshRecap(recapDeps, true);
    } catch (err) {
      console.warn('[worker] could not write the weekly recap', err);
    }
    // Sales: the job itself skips dates already settled, so this is cheap.
    if (syncIsDue(lastSalesSchedule, preferences.reportSyncMinutes, Date.now())) {
      lastSalesSchedule = Date.now();
      for (const id of salesCredentials(apps.list(), credentials.get)) queueSales(id);
    }
    // App Store analytics and keyword ranks: Apple publishes daily, so every 6 hours is plenty.
    if (syncIsDue(lastAsoSchedule, preferences.reportSyncMinutes, Date.now())) {
      lastAsoSchedule = Date.now();
      for (const a of asoApps(apps.list(), settings)) queueAso(a.id);
    }
    // Competitors' public listings, about once a day; nothing to queue, it's a few lookups.
    const watch = { apps, aso: createAsoRepo(db), settings };
    if (competitorWatchDue(watch))
      watchCompetitors(watch).catch((err: unknown) =>
        console.warn('[worker] competitor watch failed', err),
      );
    // Crashes every 30 minutes: spikes matter within the hour, not the day.
    if (syncIsDue(lastCrashSchedule, preferences.crashSyncMinutes, Date.now())) {
      lastCrashSchedule = Date.now();
      for (const id of crashCredentials(crashDeps)) queueCrashes(id);
    }
    wake();
  }

  send({ kind: 'ready' });
  schedule();
  setInterval(schedule, SCHEDULE_EVERY_MS);
}

main().catch((err: unknown) => {
  send({ kind: 'fatal', message: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
