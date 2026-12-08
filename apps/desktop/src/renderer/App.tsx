import { RepoLinkDialog } from './features/apps/RepoLinkDialog';
import { ActivityView } from './features/activity/ActivityView';
import { AppStoreSettingsDialog } from './features/app/AppStoreSettingsDialog';
import { ReleaseSheet } from './features/releases/ReleaseSheet';
import { RemoveAppDialog } from './features/apps/RemoveAppDialog';
import { CommandsDialogHost } from './features/settings/CommandsDialog';
import { AppStoreLink } from './features/app/AppStoreLink';
import { useEffect } from 'react';
import { IconButton, cn } from '@daybreak/ui';
import { AddAppWizard } from './features/apps/AddAppWizard';
import { Onboarding } from './features/onboarding/Onboarding';
import { BriefView } from './features/brief/BriefView';
import { AgentPanelIcon, RefreshIcon, SidebarIcon } from './icons';
import { AgentPanel } from './layout/AgentPanel';
import { chrome, TRAFFIC_LIGHT_INSET } from './layout/chrome';
import {
  AGENT_WIDTH,
  SIDEBAR_WIDTH,
  sidebarVisible,
  toggleSidebarFitting,
  useTight,
} from './layout/fit';
import { NAV, Sidebar } from './layout/Sidebar';
import { CrashesView } from './features/crashes/CrashesView';
import { AsoOverview } from './features/aso/AsoOverview';
import { PlanDialog } from './features/plans/PlanDialog';
import { RecapDialog } from './features/recap/RecapDialog';
import { ScreenshotsDialog } from './features/screenshots/ScreenshotsDialog';
import { ReviewDialogs } from './features/reviews/ReviewDialogs';
import { ReviewInbox } from './features/reviews/ReviewInbox';
import { AppPage } from './features/app/AppPage';
import { useAppEvents, useApps, useSettings, useSyncNow } from './lib/ipc';
import { subscribeAgentEvents, useAgent } from './lib/agent-store';
import { useUi, type View } from './lib/ui-store';
import { SettingsSidebar, SETTINGS_NAV } from './layout/SettingsSidebar';
import { SettingsView } from './features/settings/SettingsView';
import { useAgentSounds } from './lib/agent-sounds';
import { CommandPalette } from './features/palette/CommandPalette';

const TITLES: Record<View, string> = {
  activity: 'Background tasks',
  brief: 'Today',
  reviews: 'Reviews',
  crashes: 'Crashes',
  aso: 'Search & ASO',
  settings: 'Settings',
  app: 'App',
};

export function App() {
  useAppEvents();
  useAgentSounds();
  useShortcuts();
  useEffect(() => subscribeAgentEvents(), []);
  useEffect(() => void useAgent.getState().restore(), []);
  const { view, sidebarOpen: sidebarWanted, selectedAppId, appTab } = useUi();
  const agent = useAgent();
  // In a narrow window the sidebar makes way for the agent, so the page keeps a usable width.
  const sidebarOpen = sidebarVisible(sidebarWanted, agent.open, useTight());
  const apps = useApps();
  const syncNow = useSyncNow();
  const selected = apps.data?.find((a) => a.id === selectedAppId) ?? null;
  // A restored app page whose app was removed falls back to the brief.
  useEffect(() => {
    if (view === 'app' && apps.data && !selected) useUi.getState().go('brief');
  }, [view, apps.data, selected]);
  // First run: no apps and setup never finished. Once open, it stays open
  // until finished, even after the first app is added.
  const settings = useSettings().data;
  const onboarding = useUi((s) => s.onboardingOpen);
  const firstRun = settings?.onboarded === false && apps.data?.length === 0;
  useEffect(() => {
    if (firstRun) useUi.getState().setOnboardingOpen(true);
  }, [firstRun]);
  const translucent = chrome.translucent;
  const settingsSection = useUi((s) => s.settingsSection);
  const title =
    view === 'app' && selected
      ? selected.name
      : view === 'settings'
        ? (SETTINGS_NAV.find((n) => n.id === settingsSection)?.label ?? 'Settings')
        : TITLES[view];

  if (onboarding) return <Onboarding />;

  return (
    <div
      className={cn(
        'app-shell relative isolate grid h-full grid-rows-1 text-sm text-fg transition-[grid-template-columns] duration-150 motion-reduce:transition-none',
        translucent ? 'bg-transparent' : 'bg-surface-1',
      )}
      style={{
        gridTemplateColumns: `${sidebarOpen ? SIDEBAR_WIDTH : 0}px minmax(0,1fr) ${agent.open ? AGENT_WIDTH : 0}px`,
      }}
    >
      <div aria-hidden="true" className="app-wallpaper" />
      <div
        className={cn('appearance-glass min-w-0 overflow-hidden', !sidebarOpen && 'invisible')}
        inert={!sidebarOpen}
      >
        {view === 'settings' ? (
          <SettingsSidebar translucent={translucent} />
        ) : (
          <Sidebar translucent={translucent} />
        )}
      </div>

      {/* A denser glass tint keeps the work area quiet and readable. */}
      <main className="workspace-main appearance-content flex min-h-0 min-w-0 flex-col overflow-hidden bg-canvas">
        <header
          className={cn(
            'flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border pr-3 [-webkit-app-region:drag]',
            sidebarOpen ? 'pl-8' : translucent ? 'pl-[124px]' : 'pl-12',
          )}
        >
          <h1 className="truncate text-[14px] font-semibold">{title}</h1>
          <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">
            {view === 'app' && selected && <AppStoreLink app={selected} />}
            {view !== 'settings' && (
              <IconButton
                label="Sync now"
                hint={
                  selected
                    ? `Fetch the latest reviews for ${selected.name}`
                    : 'Fetch the latest reviews for every app'
                }
                shortcut="⌘R"
                tipSide="bottom"
                tipAlign="end"
                onClick={() => syncNow.mutate(selected?.id)}
              >
                <RefreshIcon />
              </IconButton>
            )}
            {!agent.open && (
              <IconButton
                label="Show agent"
                shortcut="⌘J"
                tipSide="bottom"
                tipAlign="end"
                onClick={agent.toggle}
              >
                <AgentPanelIcon />
              </IconButton>
            )}
          </div>
        </header>
        <div className="@container relative min-h-0 flex-1 overflow-y-auto">
          <Content view={view} appId={selected?.id ?? null} />
        </div>
      </main>

      <div
        className={cn(
          'workspace-agent appearance-agent appearance-glass min-h-0 min-w-0 overflow-hidden',
          !agent.open && 'invisible',
        )}
        inert={!agent.open}
      >
        <AgentPanel
          context={{
            view: TITLES[view],
            // Only the app on screen counts; a previously selected app is stale.
            appName: view === 'app' ? (selected?.name ?? null) : null,
            appId: view === 'app' ? (selected?.id ?? null) : null,
            ...(view === 'app' ? { tab: appTab } : {}),
          }}
        />
      </div>

      <ReleaseSheet />
      <RemoveAppDialog />
      <RepoLinkDialog />
      <CommandsDialogHost />
      <AddAppWizard />
      <CommandPalette />
      <PlanDialog />
      <RecapDialog />
      <ScreenshotsDialog />
      <AppStoreSettingsDialog />
      <ReviewDialogs />

      {/*
        Window controls go LAST in the DOM. Electron builds drag regions in
        document order, so an earlier no-drag button gets re-covered by any
        later drag strip (the sidebar top, the main header) and swallows clicks.
      */}
      <div
        className="fixed z-30 [-webkit-app-region:no-drag]"
        style={
          translucent
            ? { top: 11, left: TRAFFIC_LIGHT_INSET.left }
            : { top: 10, left: sidebarOpen ? SIDEBAR_WIDTH - 40 : 10 }
        }
      >
        <IconButton
          label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          shortcut="⌘\"
          size="sm"
          tipSide="bottom"
          tipAlign="start"
          onClick={toggleSidebarFitting}
        >
          <SidebarIcon />
        </IconButton>
      </div>
    </div>
  );
}

function Content({ view, appId }: { view: View; appId: string | null }) {
  if (view === 'activity') return <ActivityView />;
  if (view === 'brief') return <BriefView />;
  if (view === 'reviews') return <ReviewInbox appId={null} />;
  if (view === 'crashes') return <CrashesView />;
  if (view === 'aso') return <AsoOverview />;
  if (view === 'app' && appId) return <AppPage appId={appId} />;
  if (view === 'settings') return <SettingsView />;
  return <ComingSoon view={view} />;
}

const ROADMAP: Partial<Record<View, string>> = {};

function ComingSoon({ view }: { view: View }) {
  return (
    <Centered>
      <h2 className="text-[15px] font-semibold">{TITLES[view]}</h2>
      <p className="mt-1 text-fg-muted">{ROADMAP[view]}</p>
    </Centered>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="flex max-w-sm flex-col items-center text-center">{children}</div>
    </div>
  );
}

/** ⌘1–6 switch views, ⌘\ toggles the sidebar, ⌘, opens settings. */
function useShortcuts() {
  const { go, select, openSettings, leaveSettings } = useUi();
  const toggleAgent = useAgent((s) => s.toggle);
  const openAddApp = useUi((s) => s.openAddApp);
  const selectedAppId = useUi((s) => s.selectedAppId);
  const syncNow = useSyncNow();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const n = Number(e.key);
      const item = Number.isInteger(n) ? NAV[n - 1] : undefined;
      if (item) {
        e.preventDefault();
        go(item.view);
      } else if (e.key === '\\') {
        e.preventDefault();
        toggleSidebarFitting();
      } else if (e.key.toLowerCase() === 'r' && !e.shiftKey) {
        e.preventDefault();
        syncNow.mutate(selectedAppId ?? undefined);
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openAddApp();
      } else if (e.key.toLowerCase() === 'j') {
        e.preventDefault();
        toggleAgent();
      } else if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        useUi.getState().openPalette();
      } else if (e.key === ',') {
        e.preventDefault();
        openSettings();
      }
    };
    // Esc leaves settings, unless something else (a dialog, a field, a menu) wants it.
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || useUi.getState().view !== 'settings') return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, dialog, [role=menu], [contenteditable=true]'))
        return;
      leaveSettings();
    };
    window.addEventListener('keydown', onEsc);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onEsc);
    };
  }, [go, openSettings, leaveSettings, select, toggleAgent, openAddApp, selectedAppId, syncNow]);
}
