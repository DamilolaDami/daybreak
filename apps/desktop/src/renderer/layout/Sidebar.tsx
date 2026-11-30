import { UpdateCard } from '../features/releases/UpdateCard';
import { ReleaseCard } from '../features/releases/ReleaseCard';
import type { App } from '@daybreak/contracts';
import { Button, IconButton, SidebarItem, cn } from '@daybreak/ui';
import { AppIcon } from '../features/app/AppPage';
import {
  ChevronIcon,
  GearIcon,
  BugIcon,
  InboxIcon,
  PlanIcon,
  PlusIcon,
  RefreshIcon,
  SunriseIcon,
  SearchIcon,
  ThemeIcon,
} from '../icons';
import { useApps, useListing, usePlans, useSyncNow, useSyncState } from '../lib/ipc';
import { ago } from '../lib/time';
import { useUi, type View } from '../lib/ui-store';
import { TRAFFIC_LIGHT_INSET } from './chrome';

export const NAV: { view: View; label: string; icon: () => React.JSX.Element; shortcut: string }[] =
  [
    { view: 'brief', label: 'Today', icon: SunriseIcon, shortcut: '⌘1' },
    { view: 'reviews', label: 'Reviews', icon: InboxIcon, shortcut: '⌘2' },
    { view: 'crashes', label: 'Crashes', icon: BugIcon, shortcut: '⌘3' },
    { view: 'aso', label: 'Search & ASO', icon: SearchIcon, shortcut: '⌘4' },
  ];

const THEME_LABEL = {
  system: 'Theme: match system',
  light: 'Theme: light',
  dark: 'Theme: dark',
} as const;

/**
 * Full-bleed on the window. On macOS it has no background at all: the OS
 * vibrancy material *is* the sidebar (Mira's approach). Elsewhere it falls
 * back to the surface-1 wash.
 */
export function Sidebar({ translucent }: { translucent: boolean }) {
  const { view, selectedAppId, openApp, theme, cycleTheme, openAddApp, openSettings, go } = useUi();
  const apps = useApps();

  return (
    <aside
      aria-label="Sidebar"
      className={cn(
        'flex h-full min-w-0 flex-col select-none',
        translucent ? 'bg-transparent' : 'bg-surface-1',
      )}
    >
      {/* Clear of the traffic lights; this strip drags the window. */}
      <div
        className="shrink-0 [-webkit-app-region:drag]"
        style={{ height: translucent ? TRAFFIC_LIGHT_INSET.top : 12 }}
      />

      <nav aria-label="Main" className="px-3">
        <ul className="flex flex-col gap-0.5">
          {NAV.map((n) => (
            <li key={n.view}>
              <SidebarItem
                label={n.label}
                icon={<n.icon />}
                shortcut={n.shortcut}
                active={view === n.view}
                onClick={() => go(n.view)}
              />
            </li>
          ))}
        </ul>
      </nav>

      <section aria-labelledby="apps-heading" className="mt-6 flex min-h-0 flex-1 flex-col">
        <div className="flex h-7 items-center justify-between pr-3 pl-5">
          <h2
            id="apps-heading"
            className="text-[11px] font-semibold tracking-[0.08em] text-fg/45 uppercase"
          >
            Apps
          </h2>
          <IconButton
            label="Add app"
            hint="Connect an App Store or Google Play app"
            shortcut="⌘N"
            size="sm"
            tipSide="bottom"
            onClick={() => openAddApp()}
          >
            <PlusIcon />
          </IconButton>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-1 pb-3">
          {apps.isError && (
            <p role="alert" className="px-2 py-1.5 text-[13px] text-danger">
              Could not load apps.
            </p>
          )}
          {apps.data?.length === 0 && (
            <div className="flex flex-col items-start gap-2.5 px-2 py-2">
              <p className="text-[12.5px] leading-5 text-fg/55">
                Connect an app from App Store Connect or Google Play.
              </p>
              <Button size="sm" variant="secondary" onClick={() => openAddApp()}>
                Add your first app
              </Button>
            </div>
          )}
          <ul className="flex flex-col gap-0.5">
            {apps.data?.map((a) => (
              <li key={a.id}>
                <AppRow
                  app={a}
                  active={view === 'app' && selectedAppId === a.id}
                  onOpen={() => openApp(a.id)}
                />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="shrink-0 border-t border-fg/[0.07] px-3 pt-2 pb-3">
        <UpdateCard />
        <ReleaseCard />
        <StatusCard />
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <SidebarItem
              label="Settings"
              icon={<GearIcon />}
              shortcut="⌘,"
              active={view === 'settings'}
              onClick={() => openSettings()}
            />
          </div>
          <IconButton label={THEME_LABEL[theme]} size="sm" tipAlign="end" onClick={cycleTheme}>
            <ThemeIcon />
          </IconButton>
        </div>
      </footer>
    </aside>
  );
}

/** One app, with its real App Store icon when we have it. */
function AppRow({ app, active, onOpen }: { app: App; active: boolean; onOpen: () => void }) {
  const linked = Boolean(app.ascCredentialId && app.ascAppId);
  const icon = useListing(linked ? app.id : null).data?.iconUrl ?? null;
  return (
    <SidebarItem
      label={app.name}
      icon={<AppIcon name={app.name} url={icon} />}
      active={active}
      onClick={onOpen}
      className="h-9"
    />
  );
}

/**
 * A small status card above Settings: what needs you, and how fresh the data
 * is. Plans live in a dialog, so this is also their way in.
 */
function StatusCard() {
  const plans = usePlans().data ?? [];
  const { openPlans } = useUi();
  const state = useSyncState().data ?? [];
  const sync = useSyncNow();
  const waiting = plans.filter((p) => ['draft', 'partial', 'failed'].includes(p.status)).length;
  const broken = plans.some((p) => p.status === 'failed' || p.status === 'partial');
  // Waiting work tints the card; a failed apply uses the danger colour instead.
  const tone = !waiting ? null : broken ? 'danger' : 'accent';
  const syncing = sync.isPending || state.some((x) => x.syncing);
  const failed = state.filter((x) => x.errors.length > 0).length;
  const last = Math.max(0, ...state.map((x) => x.lastSyncAt ?? 0));
  const syncText = syncing
    ? 'Syncing reviews…'
    : failed
      ? `Couldn’t sync ${failed} app${failed === 1 ? '' : 's'}`
      : last
        ? `Synced ${ago(last)}`
        : 'Not synced yet';
  const dot = failed
    ? 'bg-danger'
    : syncing
      ? 'bg-accent animate-pulse motion-reduce:animate-none'
      : 'bg-success';

  return (
    <div
      className={cn(
        'mb-2 overflow-hidden rounded-xl border',
        tone === 'accent'
          ? 'border-accent/30 bg-accent/[0.07]'
          : tone === 'danger'
            ? 'border-danger/30 bg-danger/[0.07]'
            : 'border-fg/[0.07] bg-fg/[0.035]',
      )}
    >
      <Button
        variant="ghost"
        onClick={openPlans}
        className={cn(
          'h-auto w-full justify-start gap-2.5! rounded-none px-2.5 py-2 text-left font-normal text-fg',
          tone === 'accent'
            ? 'hover:bg-accent/[0.08]'
            : tone === 'danger'
              ? 'hover:bg-danger/[0.08]'
              : 'hover:bg-fg/[0.05]',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'relative flex size-7 shrink-0 items-center justify-center rounded-lg [&>svg]:size-3.5',
            tone === 'accent'
              ? 'bg-accent text-accent-fg shadow-[0_2px_6px_-2px_var(--accent)]'
              : tone === 'danger'
                ? 'bg-danger text-danger-fg shadow-[0_2px_6px_-2px_var(--danger)]'
                : 'bg-fg/[0.06] text-fg/50',
          )}
        >
          <PlanIcon />
          {tone && (
            <span className="absolute -top-0.5 -right-0.5 flex size-2.5">
              <span
                className={cn(
                  'absolute inset-0 animate-ping rounded-full opacity-60 motion-reduce:animate-none',
                  tone === 'danger' ? 'bg-danger' : 'bg-accent',
                )}
              />
              <span
                className={cn(
                  'relative size-2.5 rounded-full ring-2 ring-card',
                  tone === 'danger' ? 'bg-danger' : 'bg-accent',
                )}
              />
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn('block truncate text-[12.5px]', tone ? 'font-semibold' : 'font-medium')}
          >
            {waiting
              ? `${waiting} plan${waiting === 1 ? '' : 's'} need${waiting === 1 ? 's' : ''} you`
              : 'Plans'}
          </span>
          <span
            className={cn(
              'block truncate text-[11.5px]',
              tone === 'accent' ? 'text-accent' : tone === 'danger' ? 'text-danger' : 'text-fg/45',
            )}
          >
            {!waiting ? 'Nothing waiting' : broken ? 'Needs a retry' : 'Review and approve'}
          </span>
        </span>
        <span
          aria-hidden="true"
          className={cn(
            '-rotate-90 [&>svg]:size-3.5',
            tone === 'accent' ? 'text-accent' : tone === 'danger' ? 'text-danger' : 'text-fg/35',
          )}
        >
          <ChevronIcon />
        </span>
      </Button>
      {state.length > 0 && (
        <div
          className={cn(
            'flex items-center gap-2 border-t py-1 pr-1 pl-[19px]',
            tone ? 'border-fg/[0.05] bg-card/40' : 'border-fg/[0.06]',
          )}
        >
          <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', dot)} />
          <span
            aria-live="polite"
            className="min-w-0 flex-1 truncate pl-1 text-[11.5px] text-fg/50"
          >
            {syncText}
          </span>
          <IconButton
            label={failed ? 'Fetch again now' : 'Fetch new reviews now'}
            shortcut="⌘R"
            size="sm"
            tipAlign="end"
            onClick={() => sync.mutate(undefined)}
            {...(syncing ? { 'aria-busy': true } : {})}
          >
            <RefreshIcon />
          </IconButton>
        </div>
      )}
    </div>
  );
}
