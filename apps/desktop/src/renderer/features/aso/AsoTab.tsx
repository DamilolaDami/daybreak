import { useState, type ReactNode } from 'react';
import type { App, AsoFunnel } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { ChartIcon, RefreshIcon, SparkIcon } from '../../icons';
import { askAgent } from '../../lib/agent-store';
import { useAppliedChanges, useAsoFunnel, useEnableAnalytics, useSyncAso } from '../../lib/ipc';
import { ago } from '../../lib/time';
import { useUi } from '../../lib/ui-store';
import { Segmented } from '../app/Segmented';
import { SalesChart } from '../sales/SalesChart';
import { AsoKeywords } from './AsoKeywords';

type Period = 7 | 30 | 90;
type Series = 'impressions' | 'pageViews' | 'gets';
const SERIES: { id: Series; label: string; title: string }[] = [
  { id: 'impressions', label: 'Impressions', title: 'Times your app was shown in the App Store' },
  { id: 'pageViews', label: 'Page views', title: 'Product page views' },
  { id: 'gets', label: 'Get taps', title: 'Taps on Get' },
];

const n = (v: number) => v.toLocaleString();
/** "12.4%", or "–" when there's nothing to divide by. */
export const rate = (part: number, whole: number) =>
  whole > 0 ? `${((part / whole) * 100).toFixed(part / whole < 0.1 ? 1 : 0)}%` : '–';
const change = (now: number, before: number) =>
  before > 0 ? Math.round(((now - before) / before) * 100) : null;

/** Search & ASO: where people find the app, and where they drop off. */
export function AsoTab({ app }: { app: App }) {
  const [days, setDays] = useState<Period>(30);
  const q = useAsoFunnel(app.id, days);
  const sync = useSyncAso();
  const f = q.data;
  return (
    <div className="flex w-full max-w-[1040px] flex-col gap-6 px-8 pt-7 pb-14">
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[20px] leading-tight font-bold tracking-[-0.02em]">
            Search &amp; ASO
          </h2>
          <p className="mt-1 text-[12.5px] text-fg-muted">
            From App Store analytics and App Store search
            {f?.lastSyncedAt ? ` · updated ${ago(f.lastSyncedAt)}` : ''}
          </p>
        </div>
        <Segmented
          label="Period"
          value={`${days}`}
          onChange={(v) => setDays(Number(v) as Period)}
          options={[
            { id: '7', label: '7 days' },
            { id: '30', label: '30 days' },
            { id: '90', label: '90 days' },
          ]}
        />
        <Button
          variant="secondary"
          size="sm"
          loading={sync.isPending}
          tooltip="Fetch new analytics reports and check keyword ranks"
          onClick={() => sync.mutate(app.id)}
        >
          <span aria-hidden="true" className="[&>svg]:size-3.5">
            <RefreshIcon />
          </span>
          Check now
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            askAgent(
              `Look at ${app.name}’s App Store funnel, keyword ranks and competitors. Where are people dropping off, and what one listing change would you test first?`,
              { view: 'App', appName: app.name, appId: app.id, tab: 'aso' },
            )
          }
        >
          <span aria-hidden="true" className="[&>svg]:size-3.5">
            <SparkIcon />
          </span>
          Ask the agent
        </Button>
      </header>
      {f ? (
        <Funnel app={app} f={f} days={days} />
      ) : q.isError ? (
        <Banner
          tone="danger"
          title="Couldn’t read App Store analytics"
          body="Something went wrong reading saved reports."
        />
      ) : (
        <div
          aria-busy="true"
          aria-label="Loading analytics"
          className="h-[300px] animate-pulse rounded-2xl bg-fg/[0.05] motion-reduce:animate-none"
        />
      )}
      <AsoKeywords app={app} />
    </div>
  );
}

function Funnel({ app, f, days }: { app: App; f: AsoFunnel; days: number }) {
  const [series, setSeries] = useState<Series>('impressions');
  const openPlan = useUi((s) => s.openPlan);
  const enable = useEnableAnalytics();
  const first = f.days[0]?.date ?? '';
  const last = f.days.at(-1)?.date ?? '';
  const markers = (useAppliedChanges(app.id, days + 1).data ?? [])
    .filter((c) => c.date >= first && c.date <= last)
    .map((c) => ({ date: c.date, label: c.title }));

  if (f.setup === 'needs_asc')
    return (
      <Banner
        title="Connect App Store Connect to see your funnel"
        body="Impressions, page views and downloads by source come from Apple’s analytics reports. Keyword ranks below work without it."
      />
    );
  if (f.setup === 'off')
    return (
      <Banner
        title="Turn on App Store analytics"
        body="Apple only prepares impressions and product page views after you ask once. Daybreak drafts that request as a plan for you to approve. It needs a key with the Admin role, and nothing on your listing changes."
        action={
          <Button
            variant="primary"
            size="sm"
            loading={enable.isPending}
            onClick={() => enable.mutate(app.id, { onSuccess: (p) => openPlan(p.id) })}
          >
            Turn on analytics
          </Button>
        }
        error={enable.isError ? enable.error.message : f.lastError}
      />
    );
  if (f.setup === 'waiting')
    return (
      <Banner
        title="Apple is preparing your first reports"
        body="Analytics are on. Apple usually publishes the first daily reports within 1–2 days, and Daybreak picks them up on its own."
        error={f.lastError}
      />
    );

  const t = f.totals;
  const p = f.previous;
  const current = SERIES.find((s) => s.id === series) ?? SERIES[0];
  return (
    <>
      {f.lastError && (
        <Banner tone="danger" title="The last fetch didn’t finish" body={f.lastError} />
      )}
      <dl className="grid grid-cols-1 overflow-hidden rounded-2xl border border-border bg-card sm:grid-cols-3">
        <Step
          label="Impressions"
          value={n(t.impressions)}
          delta={change(t.impressions, p.impressions)}
          note="Shown in search, browse or elsewhere"
        />
        <Step
          label="Product page views"
          value={n(t.pageViews)}
          delta={change(t.pageViews, p.pageViews)}
          note={`${rate(t.pageViews, t.impressions)} of impressions`}
        />
        <Step
          label="Get taps"
          value={n(t.gets)}
          delta={change(t.gets, p.gets)}
          note={`${rate(t.gets, t.pageViews)} of page views`}
        />
      </dl>

      <section aria-label="Daily funnel" className="card px-6 pt-5 pb-4">
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <h3 className="min-w-0 flex-1 text-[14px] font-semibold">{current?.title}</h3>
          <Segmented
            label="Chart"
            value={series}
            onChange={setSeries}
            options={SERIES.map((s) => ({ id: s.id, label: s.label }))}
          />
        </div>
        <SalesChart
          key={series}
          label={current?.title ?? ''}
          points={f.days.map((d) => ({ date: d.date, value: d.counts ? d.counts[series] : null }))}
          format={n}
          markers={markers}
        />
      </section>

      <section aria-labelledby="aso-sources" className="card px-6 py-5">
        <h3 id="aso-sources" className="text-[14px] font-semibold">
          Where people find {app.name}
        </h3>
        <p className="mt-1 text-[12.5px] text-fg-muted">
          Conversion is Get taps per product page view. A source with many impressions and few page
          views points at the icon, name and screenshots; many views and few Gets points at the page
          itself.
        </p>
        <table className="mt-4 w-full text-[13px]">
          <thead className="text-left text-[12px] text-fg-muted">
            <tr>
              <th className="py-1.5 font-medium">Source</th>
              <th className="py-1.5 text-right font-medium">Impressions</th>
              <th className="py-1.5 text-right font-medium">Page views</th>
              <th className="py-1.5 text-right font-medium">Get taps</th>
              <th className="py-1.5 text-right font-medium">Conversion</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border tabular-nums">
            {f.sources.map((s) => (
              <tr key={s.source}>
                <td className="py-2 font-medium">{s.source}</td>
                <td className="py-2 text-right">{n(s.impressions)}</td>
                <td className="py-2 text-right">{n(s.pageViews)}</td>
                <td className="py-2 text-right">{n(s.gets)}</td>
                <td className="py-2 text-right">{rate(s.gets, s.pageViews)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-[12px] text-fg-muted">
          {f.daysAvailable} of {f.days.length} days reported. Apple’s reports are complete about
          three days later, so the last days can still grow.
        </p>
      </section>
    </>
  );
}

function Step({
  label,
  value,
  delta,
  note,
}: {
  label: string;
  value: string;
  delta: number | null;
  note: string;
}) {
  return (
    <div className="border-border px-5 py-4 not-last:border-b sm:not-last:border-r sm:not-last:border-b-0">
      <dt className="text-[12.5px] text-fg-muted">{label}</dt>
      <dd className="mt-1 flex items-baseline gap-2">
        <span className="text-[24px] font-semibold tabular-nums">{value}</span>
        {delta !== null && (
          <span
            className={cn(
              'text-[12.5px] tabular-nums',
              delta >= 0 ? 'text-success' : 'text-danger',
            )}
          >
            {delta >= 0 ? '+' : '−'}
            {Math.abs(delta)}%
          </span>
        )}
      </dd>
      <dd className="text-[12px] text-fg-muted">{note}</dd>
    </div>
  );
}

/** A full-width notice row: icon, sentence, optional action (never a chip). */
export function Banner({
  title,
  body,
  action,
  error,
  tone = 'info',
}: {
  title: string;
  body: string;
  action?: ReactNode;
  error?: string | null;
  tone?: 'info' | 'danger';
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'card flex items-start gap-3 px-5 py-4',
        tone === 'danger' && 'bg-danger/[0.05]',
      )}
    >
      <span
        aria-hidden="true"
        className={cn('mt-0.5 [&>svg]:size-4', tone === 'danger' ? 'text-danger' : 'text-accent')}
      >
        <ChartIcon />
      </span>
      <div className="min-w-0 flex-1 text-[13px] leading-5">
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 max-w-[70ch] text-fg-muted">{body}</p>
        {error && <p className="mt-1 text-danger">{error}</p>}
      </div>
      {action}
    </div>
  );
}
