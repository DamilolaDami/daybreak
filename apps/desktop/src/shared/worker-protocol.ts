import type { AppEvent, AppError, Channel } from '@daybreak/contracts';

/** Channels main forwards to the worker unchanged (it owns the database). */
export const workerChannels = [
  'activity.retry',
  'activity.check',
  'apps.list',
  'apps.create',
  'apps.setRepo',
  'apps.remove',
  'reviews.list',
  'reviews.detail',
  'reviews.preferences',
  'reviews.setPreferences',
  'reviews.analyze',
  'reviews.processing',
  'reviews.draft',
  'reviews.saveDraft',
  'reviews.prepareReply',
  'reviews.ignore',
  'agent.status',
  'agent.send',
  'agent.cancel',
  'credentials.list',
  'reviews.sync',
  'reviews.syncState',
  'brief.today',
  'plans.list',
  'plans.get',
  'plans.setSkipped',
  'plans.skipFailed',
  'settings.get',
  'brief.daily',
  'brief.refresh',
  'brief.prepareDrafts',
  'brief.rules',
  'brief.setRules',
  'sales.summary',
  'release.impact',
  'release.candidates',
  'crashes.list',
  'crashes.all',
  'crashes.sync',
  'sales.overview',
  'sales.sync',
  'credentials.setVendorNumber',
  'credentials.setPlayReports',
  'settings.update',
  'plans.approve',
  'plans.retry',
  'plans.discard',
  'reviews.stats',
  'chat.list',
  'chat.get',
  'chat.save',
  'chat.delete',
  'recap.latest',
  'recap.refresh',
  'changes.list',
  'plans.revert',
  'aso.funnel',
  'aso.keywords',
  'aso.setKeywords',
  'aso.sync',
  'aso.overview',
  'aso.impact',
  'memory.list',
  'memory.save',
  'memory.update',
  'memory.delete',
  'apps.testCommand',
  'apps.setTestCommand',
  'apps.commands',
  'apps.saveCommand',
  'schedules.list',
  'schedules.save',
  'schedules.remove',
  'apps.releaseBuilds',
  'apps.setReleaseBuild',
  'apps.removeCommand',
  'commands.stop',
  'folders.list',
  'folders.revoke',
] as const;

/**
 * Main-only calls: credential metadata for main's credential service. Never
 * reachable from the renderer (they are not in the IPC contract).
 */
export const internalWorkerChannels = [
  'activity.data',
  'activity.record',
  'credentials.get',
  'credentials.findByFingerprint',
  'credentials.save',
  'credentials.all',
  'plans.create',
  'reviews.byIds',
  'crashes.get',
  'store.recordStatus',
  'store.markDrafted',
  'aso.ideas',
  'aso.territories',
  'commands.runListed',
  'commands.checkFix',
  'rollouts.claimAlarm',
  'competitors.changes',
  'schedules.claimDue',
  'store.rejections',
  'schedules.claim',
  'schedules.finish',
  'commands.listed',
  'commands.result',
  'commands.changes',
  // Only main adds a folder, after its own dialog and checks.
  'folders.add',
] as const;
export type InternalChannel = (typeof internalWorkerChannels)[number];

/** Most calls answer in milliseconds; a chat turn can take minutes. */
export const workerTimeoutMs = (channel: WorkerChannel | InternalChannel): number =>
  // Two checks of up to 15 minutes each, inside one 30-minute agent tool call.
  channel === 'commands.checkFix'
    ? 1_900_000
    : channel === 'reviews.draft'
      ? 180_000
      : channel === 'agent.send' || channel === 'commands.runListed'
        ? 2_000_000
        : channel === 'agent.status'
          ? 20_000
          : 30_000;
export type WorkerChannel = (typeof workerChannels)[number] & Channel;

export type MainToWorker =
  | { kind: 'call'; id: number; channel: WorkerChannel | InternalChannel; input: unknown }
  | { kind: 'response'; id: number; ok: true; data: unknown }
  | { kind: 'response'; id: number; ok: false; error: AppError };

/**
 * What the worker may ask main for. Only main can decrypt secrets, so a sync
 * job asks for one credential's secret, uses it, and drops it (AGENTS.md §3).
 */
export interface WorkerRequests {
  'secret.forCredential': {
    params: { credentialId: string };
    result: { kind: 'asc' | 'play' | 'sentry'; secret: string; meta: Record<string, string> };
  };
}
export type WorkerRequestMethod = keyof WorkerRequests;

export type WorkerToMain =
  | { kind: 'ready' }
  | { kind: 'fatal'; message: string }
  | { kind: 'event'; event: AppEvent }
  | { kind: 'request'; id: number; method: WorkerRequestMethod; params: unknown }
  | { kind: 'reply'; id: number; ok: true; data: unknown }
  | { kind: 'reply'; id: number; ok: false; error: AppError };
