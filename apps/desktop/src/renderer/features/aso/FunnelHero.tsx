import { useState, type ReactNode } from 'react';
import type { App, AsoFunnel } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { useAppliedChanges, useAsoInsights, useEnableAnalytics } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { Segmented } from '../app/Segmented';
import { SalesChart } from '../sales/SalesChart';
import { change, compact, Delta, rate } from './parts';

type Series = 'impressions' | 'pageViews' | 'gets';
const STAGES: { id: Series; label: string; plain: string; chart: string }[] = [
  {
    id: 'impressions',
    label: 'Seen',
    plain: 'Times your app showed up in search, browsing or a link',
    chart: 'Times seen',
  },
  {
    id: 'pageViews',
    label: 'Visited',
    plain: 'Times someone opened your App Store page',
    chart: 'Page visits',
  },
  {
    id: 'gets',
    label: 'Downloaded',
    plain: 'Taps on Get (new and repeat downloads)',
    chart: 'Downloads',
  },
];

/** Apple's traffic source names, in plain words, with where that is. */
const SOURCES: Record<string, [name: string, where: string]> = {
  'App Store search': ['Searching', 'Typed a search on the App Store'],
  'App Store browse': ['Browsing', 'Today tab, charts, categories, “You might also like”'],
  'Web referrer': ['Links on websites', 'Tapped a link to your page on a website'],
  'App referrer': ['Links in other apps', 'Tapped a link in another app, like Messages'],
  'Event notification': ['In-app events', 'Saw one of your in-app events'],
  'Institutional purchase': ['Bought by an organization', 'Schools and businesses'],
};

/**
 * The funnel as the first thing on the page: how many saw the app, how many
 * opened its page, how many tapped Get, and the share that made it from one
 * step to the next. Below it, the same three as a daily chart and by source.
 */
export function FunnelHero({ app, f, days }: { app: App; f: AsoFunnel; days: number }) {
  const [series, setSeries] = useState<Series>('impressions');
  const experiments = useAsoInsights(app.id).data?.experiments ?? [];
  const first = f.days[0]?.date ?? '';
  const last = f.days.at(-1)?.date ?? '';
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const markers = [
    ...(useAppliedChanges(app.id, days + 1).data ?? []).map((c) => ({
      date: c.date,
      label: c.title,
    })),
    // A/B tests: where one started and stopped, so its effect shows on the chart.
    ...experiments.flatMap((e) => [
      ...(e.startDate ? [{ date: iso(e.startDate), label: `Test “${e.name}” started` }] : []),
      ...(e.endDate ? [{ date: iso(e.endDate), label: `Test “${e.name}” ended` }] : []),
    ]),
  ].filter((m) => m.date >= first && m.date <= last);

  if (f.setup !== 'ready') return <FunnelSetup app={app} f={f} />;
  const t = f.totals;
  const p = f.previous;
  const current = STAGES.find((s) => s.id === series) ?? STAGES[0];
  const maxSource = Math.max(1, ...f.sources.map((s) => s.impressions));

  return (
    <>
      <Hero>
        <div className="mb-6 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 id="aso-traffic" className="text-[15px] font-semibold tracking-[-0.01em]">
            Traffic, last {days} days
          </h3>
          <p className="text-[12.5px] text-fg-muted">
            The green or red % is the change from the {days} days before.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-y-6 @3xl:grid-cols-[1fr_auto_1fr_auto_1fr]">
          {STAGES.map((s, i) => (
            <Stage
              key={s.id}
              label={s.label}
              plain={s.plain}
              value={t[s.id]}
              delta={change(t[s.id], p[s.id])}
              after={
                i < STAGES.length - 1 ? (
                  <Step
                    share={rate(t[STAGES[i + 1]?.id ?? 'gets'], t[s.id])}
                    label={i === 0 ? 'of them visited' : 'of visitors downloaded'}
                  />
                ) : null
              }
            />
          ))}
        </div>
        {f.lastError && (
          <p role="alert" className="mt-4 text-[12.5px] text-danger">
            The last fetch didn’t finish: {f.lastError}
          </p>
        )}
      </Hero>

      <div className="grid gap-6 @4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section
          aria-label="Daily funnel"
          className="rounded-[22px] border border-border bg-card px-6 pt-5 pb-4"
        >
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h3 className="min-w-0 flex-1 basis-48 text-[15px] font-semibold">
              {current?.chart} per day
            </h3>
            <Segmented
              label="Chart"
              value={series}
              onChange={setSeries}
              options={STAGES.map((s) => ({ id: s.id, label: s.label }))}
            />
          </div>
          <SalesChart
            key={series}
            label={`${current?.chart ?? ''} per day`}
            points={f.days.map((d) => ({
              date: d.date,
              value: d.counts ? d.counts[series] : null,
            }))}
            format={(v) => v.toLocaleString()}
            formatAxis={compact}
            markers={markers}
          />
        </section>

        <section
          aria-labelledby="aso-sources"
          className="rounded-[22px] border border-border bg-card px-6 py-5"
        >
          <h3 id="aso-sources" className="text-[15px] font-semibold">
            How people find you
          </h3>
          <p className="mt-0.5 text-[12.5px] text-fg-muted">
            Where the people who saw {app.name} were. The bar is each one’s share; the % is how many
            of the visitors from there downloaded.
          </p>
          <ul className="mt-4 flex flex-col gap-3.5">
            {f.sources.map((s) => (
              <li key={s.source}>
                <div className="flex items-baseline gap-2 text-[13px]">
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {SOURCES[s.source]?.[0] ?? s.source}
                  </span>
                  <span className="text-[12px] text-fg-muted tabular-nums">
                    {compact(s.impressions)} seen
                  </span>
                  <span className="text-right font-semibold tabular-nums">
                    {rate(s.gets, s.pageViews)}
                    <span className="ml-1 text-[11.5px] font-normal text-fg-muted">downloaded</span>
                  </span>
                </div>
                {SOURCES[s.source] && (
                  <p className="text-[11.5px] text-fg-muted">{SOURCES[s.source]?.[1]}</p>
                )}
                <div
                  aria-hidden="true"
                  className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fg/[0.06]"
                >
                  <span
                    className="block h-full rounded-full bg-chart-1"
                    style={{ width: `${Math.max(2, (s.impressions / maxSource) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[12px] text-fg-muted">
            {f.daysAvailable} of {f.days.length} days reported. The last few days can still grow.
          </p>
        </section>
      </div>
    </>
  );
}

function Hero({ children }: { children: ReactNode }) {
  return (
    <section
      id="aso-funnel"
      tabIndex={-1}
      aria-label="App Store traffic"
      className="rounded-[26px] border border-border bg-card px-8 py-7 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_24px_48px_-32px_rgb(0_0_0/0.25)]"
    >
      {children}
    </section>
  );
}

function Stage({
  label,
  plain,
  value,
  delta,
  after,
}: {
  label: string;
  plain: string;
  value: number;
  delta: number | null;
  after: ReactNode;
}) {
  return (
    <>
      <div>
        <p className="text-[12px] font-semibold tracking-[0.06em] text-accent uppercase">{label}</p>
        <p className="mt-1.5 flex items-baseline gap-2">
          <span className="text-[34px] leading-none font-bold tracking-[-0.03em] tabular-nums">
            {compact(value)}
          </span>
          <Delta value={delta} />
        </p>
        <p className="mt-1.5 text-[12.5px] text-fg-muted">{plain}</p>
      </div>
      {after}
    </>
  );
}

/** The share that made it to the next step, drawn as an arrow between stages. */
function Step({ share, label }: { share: string; label: string }) {
  return (
    <div className="flex items-center gap-2 px-2 text-fg-muted @3xl:flex-col @3xl:justify-center @3xl:px-5">
      <span aria-hidden="true" className="hidden h-px w-10 bg-fg/20 @3xl:block" />
      <span className="text-[13px] font-semibold text-fg tabular-nums">{share}</span>
      <span className="text-[11.5px] whitespace-nowrap">{label}</span>
      <span aria-hidden="true" className="text-[14px] leading-none @3xl:rotate-0">
        →
      </span>
    </div>
  );
}

/** Not set up yet: the same hero shape, greyed out, with the one thing to do. */
function FunnelSetup({ app, f }: { app: App; f: AsoFunnel }) {
  const openPlan = useUi((s) => s.openPlan);
  const enable = useEnableAnalytics();
  const copy =
    f.setup === 'needs_asc'
      ? {
          title: 'Connect App Store Connect to see your funnel',
          body: 'How many people see your app, open its page and download it comes from Apple’s analytics. Search ranks below work without it.',
        }
      : f.setup === 'off'
        ? {
            title: 'See how many people find, visit and download it',
            body: 'Apple prepares these numbers once you ask. Daybreak drafts that request as a plan for you to approve; it needs an Admin key and changes nothing on your listing.',
          }
        : {
            title: 'Apple is preparing your first reports',
            body: 'Analytics is on. The first daily numbers usually arrive within 1–2 days, and Daybreak picks them up on its own.',
          };
  return (
    <Hero>
      <div className="grid grid-cols-3 gap-6 opacity-40" aria-hidden="true">
        {STAGES.map((s) => (
          <div key={s.id}>
            <p className="text-[12px] font-semibold tracking-[0.06em] text-accent uppercase">
              {s.label}
            </p>
            <p className="mt-1.5 text-[34px] leading-none font-bold">–</p>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-border pt-5">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">{copy.title}</p>
          <p className="mt-1 max-w-[62ch] text-[13px] text-fg-muted">{copy.body}</p>
          {(enable.isError || f.lastError) && (
            <p role="alert" className="mt-1 text-[12.5px] text-danger">
              {enable.isError ? enable.error.message : f.lastError}
            </p>
          )}
        </div>
        {f.setup === 'off' && (
          <Button
            variant="primary"
            loading={enable.isPending}
            onClick={() => enable.mutate(app.id, { onSuccess: (p) => openPlan(p.id) })}
          >
            Turn on analytics
          </Button>
        )}
        {f.setup === 'waiting' && (
          <span className={cn('inline-flex items-center gap-2 text-[13px] text-fg-muted')}>
            <span
              aria-hidden="true"
              className="size-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none"
            />
            Waiting for Apple
          </span>
        )}
      </div>
    </Hero>
  );
}
