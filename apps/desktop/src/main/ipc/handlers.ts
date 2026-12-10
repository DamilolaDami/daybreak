import { buildActivityHandlers } from './activity';
import { buildSettingsHandlers } from './settings';
import { makeStartupSettings } from '../services/startup-settings';
import { buildAppStoreSettingsHandlers } from './app-store-settings';
import { makeUpdateChecker } from '../services/updates';
import { makeNativeUpdater } from '../services/native-updater';
import { buildUpdateHandlers } from './updates';
import { buildAppRemovalHandlers } from './apps';
import { buildClipboardHandlers } from './clipboard';
import { buildReleaseImpactHandlers } from './release-impact';
import { buildFolderHandlers } from './folders';
import { app, nativeTheme, clipboard } from 'electron';
import { contract } from '@daybreak/contracts';
import type { App, ParsedInput, SettingsView } from '@daybreak/contracts';
import type { AppEvent } from '@daybreak/contracts';
import type { InternalChannel, WorkerChannel } from '../../shared/worker-protocol';
import * as creds from '../services/credentials';
import {
  buildsFor,
  catalogFor,
  draftBuildPlan,
  draftListingPlan,
  draftAnalyticsPlan,
  draftReleasePlan,
  draftReplyPlan,
  listingFor,
  readinessFor,
  type StoreSetupDeps,
} from '../services/store-setup';
import type { AgentInteractions } from '../services/agent-interactions';
import { asoInsights } from '../services/aso-insights';
import { asoMarkets } from '../services/aso-markets';
import {
  draftScreenshotPlan,
  screenshotsFor,
  type ScreenshotStaging,
} from '../services/screenshots';
import { connectRevenueCat, subscriptionMetrics } from '../services/revenuecat';
import { connectSentry, linkSentry, sentryProjects } from '../services/sentry';
import { connectAppleAds, popularity } from '../services/apple-ads';
import type { Handlers } from './register';
import { buildReviewHandlers } from './reviews';
import { buildAgentHandlers } from './agent';

type Worker = {
  call(channel: WorkerChannel | InternalChannel, input: unknown): Promise<unknown>;
  isReady(): boolean;
};

/** Main keeps app-level calls; anything touching the database goes to the worker. */
export function buildHandlers(deps: {
  worker: Worker;
  dbPath: string;
  credentialDb: creds.CredentialDb;
  storeSetup: StoreSetupDeps;
  /** Picked screenshot files; optional so tests can leave it out. */
  staging?: ScreenshotStaging;
  interactions: AgentInteractions;
  broadcast(event: AppEvent): void;
  /** Main reacts to some settings itself (the menu bar icon). */
  onSettings?(settings: SettingsView): void;
  /** The menu bar popover asks main to show the main window, or to close it. */
  menuBar?: { openMain(input: ParsedInput<'menubar.openMain'>): void; hide(): void };
  /** Runs scheduled prompts as unattended agent turns (main owns the turn). */
  schedules?: { runNow(input: unknown): Promise<{ started: boolean; reason: string | null }> };
}): Handlers {
  const updater = makeUpdateChecker({
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    installer: makeNativeUpdater(),
    canRestart: async () => {
      if (deps.interactions.currentTurn()) return false;
      const plans = contract['plans.list'].output.parse(await deps.worker.call('plans.list', {}));
      return (
        !deps.interactions.currentTurn() &&
        !plans.some((plan) => ['approved', 'running'].includes(plan.status))
      );
    },
  });
  const startup = makeStartupSettings({
    supported:
      app.isPackaged && !process.defaultApp && ['darwin', 'win32'].includes(process.platform),
    read: () => app.getLoginItemSettings().openAtLogin,
    write: (openAtLogin) => app.setLoginItemSettings({ openAtLogin }),
  });
  const { credentialDb } = deps;
  const listApps = () => deps.worker.call('apps.list', {}) as Promise<App[]>;
  const forward =
    <C extends WorkerChannel>(channel: C) =>
    (input: unknown) =>
      deps.worker.call(channel, input) as never;

  return {
    ...buildActivityHandlers(deps.worker),
    ...buildClipboardHandlers(clipboard),
    ...buildAppStoreSettingsHandlers(deps.storeSetup),
    ...buildUpdateHandlers(updater),
    'app.info': async () => ({
      version: app.getVersion(),
      platform: process.platform,
      dbPath: deps.dbPath,
      workerReady: deps.worker.isReady(),
      loginItemSupported: startup.supported,
    }),
    'app.setTheme': async ({ theme }) => {
      nativeTheme.themeSource = theme;
      return { ok: true as const };
    },
    ...buildSettingsHandlers({ worker: deps.worker, startup, onSettings: deps.onSettings }),
    'brief.daily': forward('brief.daily'),
    'brief.refresh': forward('brief.refresh'),
    'brief.prepareDrafts': forward('brief.prepareDrafts'),
    'brief.rules': forward('brief.rules'),
    'brief.setRules': forward('brief.setRules'),
    'sales.summary': forward('sales.summary'),
    ...buildReleaseImpactHandlers(deps.worker),
    'sales.overview': forward('sales.overview'),
    'sales.sync': forward('sales.sync'),
    'credentials.setVendorNumber': forward('credentials.setVendorNumber'),
    'credentials.setPlayReports': forward('credentials.setPlayReports'),
    'menubar.openMain': async (input) => {
      deps.menuBar?.openMain(input);
      return { ok: true as const };
    },
    'menubar.hide': async () => {
      deps.menuBar?.hide();
      return { ok: true as const };
    },
    'screenshots.list': ({ appId, which, locale }) =>
      screenshotsFor(deps.storeSetup, appId, which, locale),
    'screenshots.pick': async () => {
      if (!deps.staging) throw new Error('Screenshot staging is not set up');
      return deps.staging.pick();
    },
    'screenshots.propose': async (input) => {
      if (!deps.staging) throw new Error('Screenshot staging is not set up');
      return draftScreenshotPlan(deps.storeSetup, deps.staging, input);
    },
    'aso.funnel': forward('aso.funnel'),
    'aso.overview': forward('aso.overview'),
    'aso.impact': forward('aso.impact'),
    'aso.insights': ({ appId }) =>
      asoInsights(
        { ...deps.storeSetup, worker: (channel, input) => deps.worker.call(channel, input) },
        appId,
      ),
    'aso.markets': ({ appId }) =>
      asoMarkets(
        { ...deps.storeSetup, worker: (channel, input) => deps.worker.call(channel, input) },
        appId,
      ),
    'aso.keywords': forward('aso.keywords'),
    'aso.setKeywords': forward('aso.setKeywords'),
    'aso.sync': forward('aso.sync'),
    'memory.list': forward('memory.list'),
    'memory.save': forward('memory.save'),
    'memory.update': forward('memory.update'),
    'memory.delete': forward('memory.delete'),
    'apps.testCommand': forward('apps.testCommand'),
    'apps.setTestCommand': forward('apps.setTestCommand'),
    'apps.commands': forward('apps.commands'),
    'apps.saveCommand': forward('apps.saveCommand'),
    'schedules.list': forward('schedules.list'),
    'apps.releaseBuilds': forward('apps.releaseBuilds'),
    'apps.setReleaseBuild': forward('apps.setReleaseBuild'),
    'schedules.save': forward('schedules.save'),
    'schedules.remove': forward('schedules.remove'),
    'schedules.runNow': async (input) =>
      deps.schedules
        ? deps.schedules.runNow(input)
        : { started: false, reason: 'Scheduled prompts aren’t available here.' },
    'apps.removeCommand': forward('apps.removeCommand'),
    'commands.stop': forward('commands.stop'),
    'aso.enable': ({ appId }) => draftAnalyticsPlan(deps.storeSetup, appId),
    'recap.latest': forward('recap.latest'),
    'recap.refresh': forward('recap.refresh'),
    'changes.list': forward('changes.list'),
    'plans.revert': forward('plans.revert'),
    ...buildAppRemovalHandlers(deps.worker, deps.interactions),
    'apps.list': forward('apps.list'),
    'apps.create': forward('apps.create'),
    'apps.setRepo': forward('apps.setRepo'),
    'reviews.list': forward('reviews.list'),
    ...buildReviewHandlers(deps.worker),
    'agent.status': forward('agent.status'),
    ...buildAgentHandlers(deps),
    'credentials.list': forward('credentials.list'),
    'reviews.sync': forward('reviews.sync'),
    'reviews.syncState': forward('reviews.syncState'),
    'brief.today': forward('brief.today'),
    'plans.list': forward('plans.list'),
    'plans.get': forward('plans.get'),
    'plans.setSkipped': forward('plans.setSkipped'),
    'plans.skipFailed': forward('plans.skipFailed'),
    'plans.approve': forward('plans.approve'),
    'plans.retry': forward('plans.retry'),
    'plans.discard': forward('plans.discard'),
    'store.listing': ({ appId }) => listingFor(deps.storeSetup, appId),
    'listing.propose': async ({ appId, version, changes, goal }) =>
      (await draftListingPlan(deps.storeSetup, appId, version, changes, goal)).plan,
    'reviews.stats': forward('reviews.stats'),
    'store.builds': ({ appId }) => buildsFor(deps.storeSetup, appId),
    'builds.propose': async ({ appId, actions, goal }) =>
      (await draftBuildPlan(deps.storeSetup, appId, actions, goal)).plan,
    'replies.propose': async ({ appId, replies, goal }) =>
      (await draftReplyPlan(deps.storeSetup, appId, replies, goal)).plan,
    'release.readiness': ({ appId }) => readinessFor(deps.storeSetup, appId),
    'release.propose': async ({ appId, release, goal }) =>
      (await draftReleasePlan(deps.storeSetup, appId, release, goal)).plan,
    'chat.list': forward('chat.list'),
    'chat.get': forward('chat.get'),
    'chat.save': forward('chat.save'),
    'chat.delete': forward('chat.delete'),
    'store.catalog': async ({ appId }) => ({ groups: await catalogFor(deps.storeSetup, appId) }),
    'credentials.pickFile': ({ kind }) => creds.pickKeyFile(kind),
    'credentials.connectAsc': (input) => creds.connectAsc(credentialDb, input),
    'credentials.ascApps': ({ credentialId }) => creds.ascApps(credentialDb, credentialId),
    'credentials.connectPlay': (input) => creds.connectPlay(credentialDb, input),
    'credentials.connectAppleAds': (input) => connectAppleAds(credentialDb, input),
    'aso.popularity': (input) => popularity(credentialDb, input),
    'credentials.connectRevenueCat': ({ secretKey }) =>
      connectRevenueCat(credentialDb, listApps, secretKey),
    'credentials.connectSentry': async (input) => {
      const result = await connectSentry(credentialDb, listApps, input);
      await deps.worker.call('crashes.sync', {});
      return result;
    },
    'sentry.projects': () => sentryProjects(credentialDb),
    'sentry.link': async (link) => {
      await linkSentry(credentialDb, link);
      return (await deps.worker.call('crashes.sync', { appId: link.appId })) as { queued: number };
    },
    'crashes.list': forward('crashes.list'),
    'crashes.all': forward('crashes.all'),
    'crashes.sync': forward('crashes.sync'),
    'metrics.subscriptions': ({ appId }) => subscriptionMetrics(credentialDb, listApps, appId),
    'credentials.checkPlay': (input) => creds.checkPlay(credentialDb, input),
    'dialog.pickFolder': () => creds.pickFolder(),
    ...buildFolderHandlers({
      worker: deps.worker,
      places: { home: app.getPath('home'), userData: app.getPath('userData') },
      pick: () => creds.pickFolder('Choose a folder the agent can read'),
    }),
  };
}
