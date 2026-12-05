import { useState, type ReactNode } from 'react';
import type { Money, SalesDay, SalesSummary, SalesTotals } from '@daybreak/contracts';
import { cn } from '@daybreak/ui';
import { byAmount, formatCount, formatMoney } from '../../lib/money';
import { Segmented } from '../app/Segmented';
import { useAppliedChanges } from '../../lib/ipc';
import { ChangesList } from './ChangesList';
import { pointsFrom, SalesChart } from './SalesChart';

type Metrics = NonNullable<SalesDay['metrics']>;
interface Series {
  id: string;
  label: string;
  /** Chart title, e.g. "First-time downloads per day". */
  title: string;
  pick: (m: Metrics) => number;
  format: (v: number) => string;
  axis: (v: number) => string;
  /** How a total reads in the summary line. */
  total: (v: number) => string;
}

const units = (one: string, many: string) => (v: number) =>
  `${formatCount(v)} ${v === 1 ? one : many}`;

const COUNT_SERIES: Series[] = [
  {
    id: 'downloads',
    label: 'Downloads',
    title: 'First-time downloads per day',
    pick: (m) => m.firstTimeDownloads,
    format: units('download', 'downloads'),
    axis: formatCount,
    total: units('download', 'downloads'),
  },
  {
    id: 'redownloads',
    label: 'Redownloads',
    title: 'Redownloads per day',
    pick: (m) => m.redownloads,
    format: units('redownload', 'redownloads'),
    axis: formatCount,
    total: units('redownload', 'redownloads'),
  },
  {
    id: 'updates',
    label: 'Updates',
    title: 'Updates per day',
    pick: (m) => m.updates,
    format: units('update', 'updates'),
    axis: formatCount,
    total: units('update', 'updates'),
  },
];

const moneySeries = (currency: string): Series => ({
  id: currency,
  label: `Proceeds ${currency}`,
  title: `Estimated proceeds per day (${currency})`,
  pick: (m) => m.proceeds.find((p) => p.currency === currency)?.micros ?? 0,
  format: (v) => formatMoney({ currency, micros: v }),
  axis: (v) => formatMoney({ currency, micros: v }, { compact: true }),
  total: (v) => formatMoney({ currency, micros: v }),
});

/** The numbers, a chart you can switch, and one quiet line of everything else. */
export function SalesReport({
  appId,
  s,
  days,
  syncing,
}: {
  appId: string;
  s: SalesSummary;
  days: number;
  syncing: boolean;
}) {
  const first = s.days[0]?.date ?? '';
  const last = s.days.at(-1)?.date ?? '';
  // A day longer than the chart: changes made today show in the list, not yet on a bar.
  const changes = (useAppliedChanges(appId, days + 1).data ?? []).filter((c) => c.date >= first);
  const markers = changes
    .filter((c) => c.date <= last)
    .map((c) => ({ date: c.date, label: c.title }));
  const play = s.store === 'google_play';
  const currencies = byAmount(s.totals.proceeds).map((m) => m.currency);
  // Play's installs report has no redownload or money columns.
  const series = play
    ? COUNT_SERIES.filter((x) => x.id !== 'redownloads')
    : [...COUNT_SERIES, ...currencies.slice(0, 2).map(moneySeries)];
  const [pick, setPick] = useState('downloads');
  const current = series.find((x) => x.id === pick) ?? COUNT_SERIES[0];
  const noData = s.totals.daysAvailable === 0;
  const prevLabel = `vs previous ${days} days`;

  return (
    <>
      <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card @4xl:grid-cols-4">
        <Kpi
          label="First-time downloads"
          value={formatCount(s.totals.firstTimeDownloads)}
          change={pct(s.totals.firstTimeDownloads, s.previous.firstTimeDownloads, s.previous)}
          compare={prevLabel}
        />
        {play ? (
          <>
            <Kpi
              label="Estimated proceeds"
              value="–"
              change={null}
              compare={prevLabel}
              note="Not in Play’s installs report"
            />
            <Kpi
              label="Redownloads"
              value="–"
              change={null}
              compare={prevLabel}
              note="Play doesn’t report these"
            />
          </>
        ) : (
          <>
            <Kpi
              label="Estimated proceeds"
              value={money(s.totals.proceeds)}
              change={moneyPct(s.totals, s.previous)}
              compare={prevLabel}
              note={s.totals.moneyComplete ? undefined : 'Some adjustments couldn’t be valued'}
            />
            <Kpi
              label="Redownloads"
              value={formatCount(s.totals.redownloads)}
              change={pct(s.totals.redownloads, s.previous.redownloads, s.previous)}
              compare={prevLabel}
            />
          </>
        )}
        <Kpi
          label="Updates"
          value={formatCount(s.totals.updates)}
          change={pct(s.totals.updates, s.previous.updates, s.previous)}
          compare={prevLabel}
        />
      </dl>

      <p className="-mt-2 flex flex-wrap gap-x-5 gap-y-1 px-1 text-[12.5px] text-fg-muted">
        {!play && (
          <>
            <Fact label="Customer sales" value={money(s.totals.customerSales) || '–'} />
            <Fact label="In-app purchases" value={formatCount(s.totals.inAppPurchaseUnits)} />
            <Fact label="Refunds" value={formatCount(s.totals.appRefundUnits)} />
          </>
        )}
        <Fact label="Days reported" value={`${s.totals.daysAvailable} of ${days}`} />
      </p>

      <section aria-label="Daily chart" className="card px-6 pt-5 pb-4">
        <div className="mb-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <h3 className="min-w-0 flex-1 basis-48 text-[14px] font-semibold">{current?.title}</h3>
            <Segmented
              label="Chart"
              value={current?.id ?? 'downloads'}
              onChange={setPick}
              options={series.map((x) => ({ id: x.id, label: x.label }))}
            />
          </div>
          {current && !noData && (
            <p className="mt-1 text-[12.5px] text-fg-muted">
              <ChartSummary days={s.days} series={current} />
            </p>
          )}
        </div>
        {noData || !current ? (
          <p className="py-14 text-center text-[13px] text-fg-muted">
            {syncing
              ? `Fetching the last ${days} days of reports…`
              : 'Apple hasn’t published reports for this period yet.'}
          </p>
        ) : (
          <SalesChart
            key={current.id}
            label={current.title}
            points={pointsFrom(
              s.days,
              current.pick,
              current.id === 'downloads'
                ? (m) => [
                    `${formatCount(m.redownloads)} redownloads`,
                    `${formatCount(m.updates)} updates`,
                    ...(m.appRefundUnits ? [`${formatCount(m.appRefundUnits)} refunded`] : []),
                  ]
                : undefined,
            )}
            format={current.format}
            formatAxis={current.axis}
            markers={markers}
          />
        )}
        <ChangesList changes={changes} />
      </section>

      <p className="px-1 text-[12px] leading-[1.5] text-fg-muted">
        {play
          ? `Changes compare with the previous ${days} days. Downloads are Play’s first-time user installs, and updates are update events. Play usually publishes a day about two days later. Earnings aren’t in this report.`
          : `Changes compare with the previous ${days} days. Proceeds are Apple’s estimate, not your payout. Customer sales include tax. Downloads count first installs only; redownloads and updates are counted separately. Days follow Apple’s reporting day and usually appear the next morning.`}
      </p>
    </>
  );
}

/** "15 downloads · 0.5 a day · best Nov 26 (2)" for the selected series. */
function ChartSummary({ days, series }: { days: SalesDay[]; series: Series }) {
  const have = days.filter((d) => d.metrics);
  const values = have.map((d) => ({ date: d.date, v: d.metrics ? series.pick(d.metrics) : 0 }));
  const total = values.reduce((n, x) => n + x.v, 0);
  const best = values.reduce<(typeof values)[number] | null>(
    (b, x) => (!b || x.v > b.v ? x : b),
    null,
  );
  const avg = have.length ? total / have.length : 0;
  const isMoney = !COUNT_SERIES.some((c) => c.id === series.id);
  const day = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
    });
  return (
    <>
      <span className="font-medium text-fg tabular-nums">{series.total(total)}</span>
      {' · '}
      <span className="tabular-nums">
        {isMoney
          ? `${series.format(Math.round(avg))} a day`
          : `${avg.toLocaleString(undefined, { maximumFractionDigits: 1 })} a day`}
      </span>
      {best && best.v > 0 && (
        <span className="whitespace-nowrap">
          {' · best day '}
          <span className="tabular-nums">
            {day(best.date)}, {isMoney ? series.format(best.v) : formatCount(best.v)}
          </span>
        </span>
      )}
    </>
  );
}

function money(list: Money[]) {
  const nonzero = byAmount(list);
  // All zero is a real "nothing earned", not missing data.
  const first = list[0];
  if (nonzero.length === 0) return first ? formatMoney({ ...first, micros: 0 }) : '';
  return nonzero.map((m) => formatMoney(m)).join(' + ');
}

type Change = { pct: number | null; tone: 'good' | 'bad' | 'flat' } | null;

function pct(now: number, before: number, prev: SalesTotals, upIsBad = false): Change {
  if (prev.daysAvailable === 0) return null;
  if (before === 0) return now === 0 ? { pct: 0, tone: 'flat' } : { pct: null, tone: 'good' };
  const p = Math.round(((now - before) / before) * 100);
  if (p === 0) return { pct: 0, tone: 'flat' };
  return { pct: p, tone: p > 0 === !upIsBad ? 'good' : 'bad' };
}

function moneyPct(now: SalesTotals, prev: SalesTotals): Change {
  const top = byAmount(now.proceeds)[0];
  if (!top) return prev.daysAvailable ? { pct: 0, tone: 'flat' } : null;
  const before = prev.proceeds.find((p) => p.currency === top.currency)?.micros ?? 0;
  return pct(top.micros, before, prev);
}

function Kpi({
  label,
  value,
  change: c,
  compare,
  note,
}: {
  label: string;
  value: string;
  change: Change;
  compare: string;
  note?: string | undefined;
}) {
  let delta: ReactNode;
  if (note) delta = note;
  else if (!c) delta = 'No earlier data';
  else if (c.pct === null) delta = <Tone tone="good">New this period</Tone>;
  else if (c.pct === 0) delta = 'No change';
  else
    delta = (
      <Tone tone={c.tone}>
        {c.pct > 0 ? '↑' : '↓'} {Math.abs(c.pct)}%<span className="sr-only"> {compare}</span>
      </Tone>
    );
  return (
    <div className="flex min-w-0 flex-col gap-1.5 border-border px-5 pt-4 pb-4 not-last:border-r @max-4xl:[&:nth-child(-n+2)]:border-b @max-4xl:[&:nth-child(2)]:border-r-0">
      <dt className="text-[12px] font-medium text-fg-muted">{label}</dt>
      <dd className="truncate text-[28px] leading-none font-bold tracking-[-0.03em] tabular-nums">
        {value || '–'}
      </dd>
      <dd className="truncate text-[12px] leading-4 text-fg-muted">{delta}</dd>
    </div>
  );
}

function Tone({ tone, children }: { tone: 'good' | 'bad' | 'flat'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'font-medium tabular-nums',
        tone === 'good' && 'text-success',
        tone === 'bad' && 'text-danger',
      )}
    >
      {children}
    </span>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <span className="whitespace-nowrap">
      {label} <span className="font-medium text-fg tabular-nums">{value}</span>
    </span>
  );
}
