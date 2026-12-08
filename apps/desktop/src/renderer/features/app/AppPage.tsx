import { ConnectionBanner } from '../activity/ConnectionBanner';
import { ReleaseImpactTab } from '../release-impact/ReleaseImpactTab';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button, cn } from '@daybreak/ui';
import { AppErrorClient, useApps, useListing, usePlans } from '../../lib/ipc';
import { cachedImage } from '../../lib/images';
import { useUi, type AppTab } from '../../lib/ui-store';
import { ReviewInbox } from '../reviews/ReviewInbox';
import { SubscriptionsTab } from '../store/StoreSetupView';
import { SalesTab } from '../sales/SalesTab';
import { AsoTab } from '../aso/AsoTab';
import { BuildsTab } from './BuildsTab';
import { Overview } from './Overview';
import { AppMenu } from '../apps/AppMenu';

const TABS: { id: AppTab; label: string }[] = [
  { id: 'overview', label: 'App Store page' },
  { id: 'builds', label: 'Builds & TestFlight' },
  { id: 'sales', label: 'Sales' },
  { id: 'aso', label: 'Search & ASO' },
  { id: 'impact', label: 'Release impact' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'subscriptions', label: 'Subscriptions' },
];

/** Everything about one app in one place. */
export function AppPage({ appId }: { appId: string }) {
  const app = (useApps().data ?? []).find((a) => a.id === appId) ?? null;
  const linked = Boolean(app?.ascCredentialId && app.ascAppId);
  const listing = useListing(linked ? appId : null);
  const { appTab, setAppTab, openAddApp } = useUi();
  const tabsId = useId();
  if (!app) return null;

  let body: ReactNode;
  if (appTab === 'reviews') body = <ReviewInbox appId={appId} />;
  else if (appTab === 'impact') body = <ReleaseImpactTab key={app.id} app={app} />;
  else if (appTab === 'sales') body = <SalesTab app={app} />;
  else if (appTab === 'aso') body = <AsoTab key={app.id} app={app} />;
  else if (appTab === 'builds')
    body = linked ? (
      <BuildsTab appId={appId} />
    ) : (
      <Empty
        title="Not connected to App Store Connect"
        body="Connect this app with an API key to see its builds and TestFlight here."
      />
    );
  else if (appTab === 'subscriptions')
    body = (
      <div className="w-full max-w-[960px] px-8 pt-6 pb-12">
        <SubscriptionsTab appId={appId} />
      </div>
    );
  else if (!linked)
    body = (
      <Empty
        title="Not connected to App Store Connect"
        body="Connect this app with an API key to see and edit its App Store page here."
      >
        <Button variant="primary" onClick={() => openAddApp()}>
          Connect App Store Connect
        </Button>
      </Empty>
    );
  else if (listing.isPending) body = <Empty title="Loading the App Store page…" />;
  else if (listing.isError || !listing.data)
    body = (
      <Empty
        title="Couldn’t read the listing"
        body={
          listing.error instanceof AppErrorClient ? listing.error.message : 'Something went wrong.'
        }
      >
        <Button size="sm" onClick={() => void listing.refetch()}>
          Try again
        </Button>
      </Empty>
    );
  else body = <Overview key={appId} app={app} listing={listing.data} />;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-8">
        <Tabs id={tabsId} value={appTab} onChange={setAppTab} appId={appId} />
        <span className="flex-1" />
        <AppMenu app={app} size="md" />
      </div>
      <ConnectionBanner
        sources={['reviews', 'sales', 'crashes', 'analytics', 'keywords']}
        appId={appId}
      />
      <div
        role="tabpanel"
        id={`${tabsId}-${appTab}`}
        aria-labelledby={`${tabsId}-tab-${appTab}`}
        className="relative min-h-0 flex-1 overflow-y-auto"
      >
        {body}
      </div>
    </div>
  );
}

/** ARIA tabs: arrow keys move between tabs (WAI-ARIA tabs pattern). */
function Tabs({
  id,
  value,
  onChange,
  appId,
}: {
  id: string;
  value: AppTab;
  onChange: (t: AppTab) => void;
  appId: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const drafts = (usePlans(appId).data ?? []).filter((p) => p.status === 'draft').length;
  const onKey = (e: KeyboardEvent, i: number) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (i + dir + TABS.length) % TABS.length;
    const t = TABS[next];
    if (t) onChange(t.id);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label="App sections"
      className="-ml-3 flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none]"
    >
      {TABS.map((t, i) => {
        const selected = t.id === value;
        return (
          <Button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={`${id}-tab-${t.id}`}
            role="tab"
            aria-selected={selected}
            aria-controls={`${id}-${t.id}`}
            tabIndex={selected ? 0 : -1}
            variant="ghost"
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              '-mb-px h-11 shrink-0 rounded-none border-b-2 px-3 text-[13.5px] whitespace-nowrap',
              selected
                ? 'border-accent font-semibold text-fg hover:bg-transparent'
                : 'border-transparent text-fg-muted hover:bg-transparent hover:text-fg',
            )}
          >
            {t.label}
            {t.id === 'subscriptions' && drafts > 0 && (
              <span className="text-[12px] tabular-nums text-accent">{drafts}</span>
            )}
          </Button>
        );
      })}
    </div>
  );
}

function Empty({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-8 py-16 text-center">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {body && <p className="mt-1 max-w-md text-[13px] leading-5 text-fg-muted">{body}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

/** The app's real icon when App Store Connect has one, else a letter tile. */
export function AppIcon({ name, url }: { name: string; url: string | null }) {
  // iOS corner radius is ≈22.4% of the size.
  const box = 'size-[18px] rounded-[4px]';
  if (url) {
    return (
      <img
        src={cachedImage(url)}
        alt=""
        aria-hidden="true"
        className={cn(box, 'shrink-0 border border-black/[0.06] object-cover')}
      />
    );
  }
  const hues = [24, 200, 150, 280, 340, 50, 110];
  const hue = hues[[...name].reduce((h, c) => h + c.charCodeAt(0), 0) % hues.length];
  return (
    <span
      aria-hidden="true"
      className={cn(
        box,
        'inline-flex shrink-0 items-center justify-center text-[10px] font-bold text-white',
      )}
      style={{ background: `oklch(0.62 0.14 ${hue})` }}
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
