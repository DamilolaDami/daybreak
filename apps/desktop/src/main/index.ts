import { DEFAULT_SETTINGS, syncIsDue } from '@daybreak/contracts';
import { makeNotificationGate } from './services/notification-gate';
import { handleWindowClose } from './services/window-close';
import { join } from 'node:path';
import { app, BrowserWindow, Notification } from 'electron';
import type {
  AppEvent,
  AppSettings,
  BriefRules,
  DailyBrief,
  Plan,
  PlanSummary,
  Review,
} from '@daybreak/contracts';
import { installAppMenu, setAppIdentity } from './app-identity';
import { buildHandlers } from './ipc/handlers';
import { registerIpc } from './ipc/register';
import { serveImageCache } from './image-cache';
import { registerAppScheme, serveRenderer } from './protocol';
import { devServerUrl, isTrustedSender } from './security';
import { makeAgentInteractions } from './services/agent-interactions';
import { startAgentToolServer } from './services/agent-tools';
import { makeCredentialDb, secretForCredential } from './services/credentials';
import { makeNotifier } from './services/notifier';
import { makeScreenshotStaging } from './services/screenshots';
import { makeMenuBar } from './menu-bar-tray';
import { draftReleaseForBuild } from './services/store-setup';
import { makeStoreWatcher } from './services/store-watcher';
import { GUARD_EVERY_MS, makeRolloutGuard } from './services/rollout-guard';
import { makeScheduledPrompts, SCHEDULE_TICK_MS } from './services/scheduled-prompts';
import { rolloutsFor } from './services/agent-tools-rollouts';
import { playAccountFor } from './services/credentials';
import { createPlayVitalsReader } from '@daybreak/connector-google-play';
import { ascClientFor } from './services/credentials';
import { readStoreStatus } from '@daybreak/connector-app-store-connect';
import { createMainWindow } from './windows/create-window';
import { startWorker } from './worker-client';

setAppIdentity();
registerAppScheme();

if (!app.requestSingleInstanceLock()) app.quit();

const broadcast = (e: AppEvent) => {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('app:event', e);
};

let mainWindow: BrowserWindow | null = null;
let preferences = DEFAULT_SETTINGS;
let quitting = false;
app.on('before-quit', () => {
  quitting = true;
});
function openMainWindow() {
  mainWindow = createMainWindow();
  const win = mainWindow;
  win.on('close', (event) =>
    handleWindowClose({
      quitting,
      behavior: preferences.closeBehavior,
      preventDefault: () => event.preventDefault(),
      hide: () => win.hide(),
      minimize: () => win.minimize(),
      quit: () => app.quit(),
    }),
  );
  mainWindow.on('closed', () => (mainWindow = null));
  return mainWindow;
}

/**
 * Bring the main window forward (opening it again if it was closed), then
 * hand it `events` once its page can hear them.
 */
function showMainWindow(...events: AppEvent[]) {
  const fresh = !mainWindow || mainWindow.isDestroyed();
  const win = fresh ? openMainWindow() : (mainWindow as BrowserWindow);
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  const send = () => events.forEach((e) => win.webContents.send('app:event', e));
  if (fresh) win.webContents.once('did-finish-load', send);
  else send();
}

app.on('second-instance', () => showMainWindow());

app.whenReady().then(async () => {
  installAppMenu({
    openSettings: () => {
      showMainWindow();
      broadcast({ type: 'ui.navigate', view: 'settings' });
    },
  });
  if (!devServerUrl()) serveRenderer(join(import.meta.dirname, '../renderer'));
  const stagingDir = join(app.getPath('userData'), 'screenshot-staging');
  serveImageCache(join(app.getPath('userData'), 'image-cache'), stagingDir);
  const staging = makeScreenshotStaging(stagingDir);

  const dbPath = join(app.getPath('userData'), 'daybreak.sqlite');

  // Tools reach the worker lazily: the tool server must exist before the
  // worker starts (the worker hands its URL to the agent CLIs).
  let worker: ReturnType<typeof startWorker> | null = null;
  const call = (channel: Parameters<ReturnType<typeof startWorker>['call']>[0], input: unknown) => {
    if (!worker) throw new Error('Worker not started');
    return worker.call(channel, input);
  };
  const credentialDb = makeCredentialDb(call);
  const interactions = makeAgentInteractions({
    broadcast,
    getPlan: (planId) => call('plans.get', { planId }),
  });
  // A scheduled run has no chat to show cards in; its work is its draft plans.
  const chatBroadcast = (event: AppEvent) => {
    if (event.type.startsWith('agent.') && interactions.isUnattended()) return;
    broadcast(event);
  };
  const tools = await startAgentToolServer(
    {
      listApps: () => call('apps.list', {}) as never,
      listCredentials: () => call('credentials.list', {}) as never,
      credentialDb,
      createPlan: (plan) => call('plans.create', plan) as never,
      reviewsByIds: (ids) => call('reviews.byIds', { ids }) as never,
      worker: (channel, input) => call(channel, input),
      broadcast: chatBroadcast,
      interactions,
      staging,
      folderPlaces: { home: app.getPath('home'), userData: app.getPath('userData') },
    },
    app.getVersion(),
  );

  // Dock badge and native notifications, fed by worker events.
  const notify = makeNotificationGate({
    settings: () => call('settings.get', {}) as Promise<AppSettings>,
    send: ({ title, body, open }) => {
      if (!Notification.isSupported()) return;
      const n = new Notification({ title, body });
      n.on('click', () => {
        showMainWindow();
        broadcast(open);
      });
      n.show();
    },
  });
  const notifier = makeNotifier({
    notify: (notice) =>
      void notify(notice).catch(() => console.warn('Could not read notification preferences')),
    setBadge: (count) => void app.setBadgeCount(count),
    focused: () => BrowserWindow.getFocusedWindow() !== null,
    settings: () => call('settings.get', {}) as Promise<AppSettings>,
    rules: () => call('brief.rules', {}) as Promise<BriefRules>,
    listPlans: () => call('plans.list', {}) as Promise<PlanSummary[]>,
    listApps: () => call('apps.list', {}) as never,
    newReviews: async (appId, limit) =>
      (
        (await call('reviews.list', { appId, status: 'new', cursor: null })) as { items: Review[] }
      ).items.slice(0, limit),
  });

  const menuBar = makeMenuBar({
    brief: () => call('brief.daily', {}) as Promise<DailyBrief>,
    open: () => showMainWindow(),
    hide: async () => {
      await call('settings.update', { menuBarBrief: false });
      await menuBar.setEnabled(false);
    },
  });
  const storeSetup = {
    listApps: () => call('apps.list', {}) as never,
    credentialDb,
    createPlan: (plan: Plan) => call('plans.create', plan) as Promise<Plan>,
    reviewsByIds: (ids: string[]) => call('reviews.byIds', { ids }) as never,
  };
  const watcher = makeStoreWatcher({
    listApps: () => call('apps.list', {}) as never,
    readStatus: async (a) =>
      readStoreStatus(
        await ascClientFor(credentialDb, a.ascCredentialId, { priority: 'background' }),
        a.ascAppId,
      ),
    record: (appId, read) => call('store.recordStatus', { appId, read }),
    recordCheck: (scopeId, errorCode) =>
      call('activity.record', { source: 'store', scopeId, errorCode }),
    claimDraft: async (appId, buildId) =>
      ((await call('store.markDrafted', { appId, buildId })) as { first: boolean }).first,
    draftRelease: (appId, build) => draftReleaseForBuild(storeSetup, appId, build),
    emit: (event) => {
      broadcast(event);
      notifier.onEvent(event);
      if (event.type === 'store.changed' && event.planId)
        broadcast({ type: 'plans.changed', planId: event.planId });
    },
    warn: (m) => console.warn(`[store-watch] ${m}`),
  });

  const guard = makeRolloutGuard({
    listApps: () => call('apps.list', {}) as never,
    rollouts: (a) => rolloutsFor({ credentialDb }, a, 'background'),
    vitals: async (a) => {
      if (!a.playCredentialId || !a.packageName) return null;
      const reader = createPlayVitalsReader(await playAccountFor(credentialDb, a.playCredentialId));
      const [crash, anr] = await Promise.all([
        reader.crashRate(a.packageName, 14),
        reader.anrRate(a.packageName, 14).catch(() => []),
      ]);
      return { crash, anr };
    },
    crashes: (appId) => call('crashes.list', { appId }),
    claim: async (key) =>
      ((await call('rollouts.claimAlarm', { key })) as { first: boolean }).first,
    createPlan: (plan: Plan) => call('plans.create', plan) as Promise<Plan>,
    emit: (event) => {
      broadcast(event);
      notifier.onEvent(event);
    },
    warn: (m) => console.warn(`[rollout-guard] ${m}`),
  });
  setInterval(() => void guard.tick(), GUARD_EVERY_MS);

  const schedules = makeScheduledPrompts({
    worker: (channel, input) => call(channel, input),
    interactions,
    listApps: () => call('apps.list', {}) as never,
    broadcast: (event) => {
      broadcast(event);
      notifier.onEvent(event);
    },
    warn: (m) => console.warn(`[schedules] ${m}`),
  });
  setInterval(() => void schedules.tick(), SCHEDULE_TICK_MS);

  let lastStorePoll = 0;
  const pollStore = () => {
    if (!syncIsDue(lastStorePoll, preferences.storeSyncMinutes, Date.now())) return;
    lastStorePoll = Date.now();
    void watcher.tick();
  };
  const applySettings = (s: AppSettings) => {
    preferences = s;
    void menuBar
      .setEnabled(s.menuBarBrief)
      .catch(() => console.warn('Could not update the menu bar icon'));
  };

  worker = startWorker({
    entry: join(import.meta.dirname, 'worker.js'),
    dbPath,
    agentDir: join(app.getPath('userData'), 'agent-workspace'),
    stagingDir,
    worktreeDir: join(app.getPath('userData'), 'worktrees'),
    mcp: { url: tools.url, token: tools.token },
    onRequest: async (method, params) => {
      if (method === 'secret.forCredential') {
        return secretForCredential(credentialDb, (params as { credentialId: string }).credentialId);
      }
      throw new Error(`Unknown worker request ${String(method)}`);
    },
    onEvent: (event) => {
      if (event.type === 'agent.stream' && event.turnId.startsWith('schedule-')) return;
      broadcast(event);
      notifier.onEvent(event);
      menuBar.onEvent(event);
      if (event.type === 'worker.ready') {
        void (call('settings.get', {}) as Promise<AppSettings>)
          .then((s) => {
            applySettings(s);
            pollStore();
            void guard.tick();
          })
          .catch(() => undefined);
      }
      if (event.type === 'plans.changed')
        void interactions
          .changed(event.planId)
          .catch(() => console.warn('Could not read plan feedback'));
    },
    onExit: (code) => console.error(`[worker] exited with code ${code}`),
  });

  registerIpc(
    buildHandlers({
      worker,
      interactions,
      broadcast,
      dbPath,
      credentialDb,
      storeSetup,
      staging,
      onSettings: applySettings,
      schedules,
      menuBar: {
        openMain: ({ navigate }) => {
          menuBar.hidePopover();
          showMainWindow(...(navigate ? [navigate] : []));
        },
        hide: () => menuBar.hidePopover(),
      },
    }),
    isTrustedSender,
  );
  openMainWindow();
  setInterval(pollStore, 60_000);

  app.on('activate', () => {
    showMainWindow();
  });
  app.on('before-quit', () => {
    menuBar.destroy();
    worker?.stop();
    void tools.close();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
