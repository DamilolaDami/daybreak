import { ConnectionBanner } from '../activity/ConnectionBanner';
import { useState } from 'react';
import type { AsoOverview as Overview } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { RefreshIcon } from '../../icons';
import { call, useApps, useAsoOverview } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { PlanAppIcon, useAppLookup } from '../plans/plan-app';
import { Banner } from './AsoTab';
import { AnswerLine } from './Chapter';
import { overviewAnswer } from './chapters';
import { change, compact, Delta, Panel, rate } from './parts';

/** Search & ASO across every app: who's slipping, what's moving, who you keep meeting. */
export function AsoOverview() {
  const q = useAsoOverview();
  const apps = useApps().data ?? [];
  const o = q.data;
  const [busy, setBusy] = useState<'sync' | 'enable' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const openPlans = useUi((s) => s.openPlans);
  const off = o?.apps.filter((a) => a.setup === 'off') ?? [];
  const headline = o ? overviewAnswer(o) : null;

  const syncAll = async () => {
    setBusy('sync');
    await Promise.all(apps.map((a) => call('aso.sync', { appId: a.id }).catch(() => undefined)));
    setBusy(null);
  };
  // One plan per app (a plan belongs to one app); the plans list opens to approve them.
  const enableAll = async () => {
    setBusy('enable');
    setError(null);
    const failed: string[] = [];
    for (const a of off)
      await call('aso.enable', { appId: a.appId }).catch((e: Error) =>
        failed.push(`${a.name}: ${e.message}`),
      );
    setBusy(null);
    if (failed.length) setError(failed.join(' · '));
    openPlans();
  };

  return (
    <div className="flex w-full max-w-[1080px] flex-col gap-6 px-8 pt-7 pb-14">
      <ConnectionBanner sources={['analytics', 'keywords']} inline />
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] leading-[1.1] font-bold tracking-[-0.035em]">
            Search &amp; ASO
          </h1>
          <p className="mt-1 text-[12.5px] text-fg-muted">
            How people find each app on the App Store · last 30 days vs the 30 before · open an app
            to see what to do next
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          loading={busy === 'sync'}
          tooltip="Fetch new analytics reports and check every tracked term"
          onClick={() => void syncAll()}
        >
          <span aria-hidden="true" className="[&>svg]:size-3.5">
            <RefreshIcon />
          </span>
          Check all now
        </Button>
      </header>

      {off.length > 0 && (
        <Banner
          title={`App Store analytics is off for ${off.length === 1 ? off[0]?.name : `${off.length} apps`}`}
          body="Without it there are no impressions or page views to compare. Turning it on is one plan per app for you to approve; it needs an Admin key."
          error={error}
          action={
            <Button
              variant="primary"
              size="sm"
              loading={busy === 'enable'}
              onClick={() => void enableAll()}
            >
              Turn on for {off.length === 1 ? 'it' : `${off.length} apps`}
            </Button>
          }
        />
      )}

      {headline && <AnswerLine answer={headline} className="text-[15px]" />}

      {o ? (
        <Body o={o} />
      ) : q.isError ? (
        <Banner tone="danger" title="Couldn’t read Search & ASO" body={q.error.message} />
      ) : (
        <div
          aria-busy="true"
          aria-label="Loading"
          className="h-[320px] animate-pulse rounded-2xl bg-fg/[0.05] motion-reduce:animate-none"
        />
      )}
    </div>
  );
}

function Body({ o }: { o: Overview }) {
  const appFor = useAppLookup();
  // Biggest drop in Get taps first: the app that needs you is at the top.
  const rows = [...o.apps].sort(
    (a, b) =>
      Number(b.setup === 'ready') - Number(a.setup === 'ready') ||
      (change(a.totals.gets, a.previous.gets) ?? 0) - (change(b.totals.gets, b.previous.gets) ?? 0),
  );
  const up = o.movers.filter((m) => m.change > 0);
  const down = o.movers.filter((m) => m.change < 0);
  return (
    <>
      <section aria-label="Your apps">
        <ul className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {rows.map((a) => (
            <AppCard key={a.appId} a={a} app={appFor(a.appId)} />
          ))}
        </ul>
      </section>

      <div className="grid gap-6 @4xl:grid-cols-2">
        <Movers title="Climbing this week" list={up} empty="No tracked term moved up this week." />
        <Movers title="Falling this week" list={down} empty="Nothing fell this week." />
      </div>

      <Panel
        labelledBy="aso-shared"
        title="Up against more than one of your apps"
        hint="Apps in the top 10 for terms you track on two or more apps."
      >
        {o.sharedCompetitors.length === 0 ? (
          <p className="mt-3 text-[13px] text-fg-muted">
            None yet. Track search terms on each app to see who you share results with.
          </p>
        ) : (
          <ul className="mt-4 grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
            {o.sharedCompetitors.map((c) => (
              <li key={c.id} className="rounded-xl border border-border px-3.5 py-3">
                <p className="line-clamp-2 text-[13px] leading-snug font-medium">{c.name}</p>
                <p className="mt-1.5 text-[12px] text-fg-muted tabular-nums">
                  {c.rating !== null && (
                    <span className="font-semibold text-fg">{c.rating.toFixed(1)}★ </span>
                  )}
                  {compact(c.ratings)} ratings
                </p>
                <p className="mt-0.5 truncate text-[12px] text-fg-muted">
                  Above {c.appIds.map((id) => appFor(id)?.name ?? 'an app').join(', ')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

const SETUP: Record<Overview['apps'][number]['setup'], string> = {
  ready: '',
  needs_asc: 'Not connected to App Store Connect',
  off: 'Analytics is off',
  waiting: 'Waiting for Apple’s first report',
};

/** One app: its three funnel numbers with the change, and conversion. Opens its tab. */
function AppCard({
  a,
  app,
}: {
  a: Overview['apps'][number];
  app: ReturnType<ReturnType<typeof useAppLookup>>;
}) {
  const openApp = useUi((s) => s.openApp);
  const ready = a.setup === 'ready';
  return (
    <li>
      <Button
        variant="ghost"
        onClick={() => openApp(a.appId, 'aso')}
        className={cn(
          'h-auto w-full flex-col items-stretch gap-0 overflow-hidden rounded-[20px] border border-border bg-card px-5 py-4 text-left font-normal whitespace-normal text-fg hover:bg-card',
        )}
      >
        <span className="flex items-center gap-2.5">
          <PlanAppIcon app={app} size={28} />
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{a.name}</span>
          {ready && (
            <span className="text-right leading-tight">
              <span className="block text-[13px] font-semibold tabular-nums">
                {rate(a.totals.gets, a.totals.pageViews)}
              </span>
              <span className="block text-[11px] text-fg-muted">of visitors download</span>
            </span>
          )}
        </span>
        {ready ? (
          <span className="mt-4 grid grid-cols-3 gap-2">
            {(
              [
                ['Seen', a.totals.impressions, a.previous.impressions],
                ['Visited', a.totals.pageViews, a.previous.pageViews],
                ['Downloaded', a.totals.gets, a.previous.gets],
              ] as const
            ).map(([label, now, before]) => (
              <span key={label} className="flex min-w-0 flex-col">
                <span className="text-[11px] font-medium tracking-[0.04em] text-fg-muted uppercase">
                  {label}
                </span>
                <span className="text-[18px] font-bold tabular-nums">{compact(now)}</span>
                <Delta value={change(now, before)} />
              </span>
            ))}
          </span>
        ) : (
          <span className="mt-4 flex items-center gap-2 text-[12.5px] text-fg-muted">
            <span
              aria-hidden="true"
              className={cn(
                'size-1.5 rounded-full',
                a.setup === 'waiting' ? 'bg-accent' : 'bg-fg/30',
              )}
            />
            {SETUP[a.setup]}
          </span>
        )}
        <span className="mt-3 flex items-center gap-2 border-t border-border pt-2.5 text-[12px] text-fg-muted">
          <span className="min-w-0 flex-1 truncate">
            {a.trackedKeywords
              ? `${a.trackedKeywords} search term${a.trackedKeywords === 1 ? '' : 's'} tracked`
              : 'No search terms tracked yet'}
          </span>
          <span aria-hidden="true" className="shrink-0 font-medium text-fg">
            Open details →
          </span>
        </span>
      </Button>
    </li>
  );
}

function Movers({
  title,
  list,
  empty,
}: {
  title: string;
  list: Overview['movers'];
  empty: string;
}) {
  const openApp = useUi((s) => s.openApp);
  return (
    <section aria-label={title} className="rounded-[22px] border border-border bg-card px-6 py-5">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mt-0.5 text-[12px] text-fg-muted">
        Search terms that moved in App Store results since last week. #6 means 6th place.
      </p>
      {list.length === 0 ? (
        <p className="mt-2 text-[13px] text-fg-muted">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {list.map((m) => (
            <li key={`${m.appId}:${m.keyword}`}>
              <Button
                variant="ghost"
                onClick={() => openApp(m.appId, 'aso')}
                className="h-auto w-full justify-start gap-3 rounded-none px-0 py-2 text-left font-normal text-fg"
              >
                <span className="min-w-0 flex-1 truncate text-[13px]">
                  <span className="font-medium">{m.keyword}</span>
                  <span className="text-fg-muted"> · {m.appName}</span>
                </span>
                <span className="shrink-0 text-[12.5px] text-fg-muted tabular-nums">
                  {m.rank === null ? 'Not in top 200' : `#${m.rank}`}
                </span>
                <span
                  className={cn(
                    'w-12 shrink-0 text-right text-[12.5px] font-semibold tabular-nums',
                    m.change > 0 ? 'text-success' : 'text-danger',
                  )}
                >
                  {m.change > 0 ? '▲' : '▼'} {Math.abs(m.change)}
                  <span className="sr-only">{m.change > 0 ? ' places up' : ' places down'}</span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
