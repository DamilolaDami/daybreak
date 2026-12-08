import { useState } from 'react';
import type { App, ChangeImpact as Impact, ImpactMetric } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { useAsoImpact } from '../../lib/ipc';
import { compact, Panel } from './parts';

const SHOWN = 3;

const METRICS: Record<ImpactMetric['key'], { label: string; rate: boolean }> = {
  impressions: { label: 'Seen a day', rate: false },
  pageViewRate: { label: 'Opened the page', rate: true },
  conversion: { label: 'Downloaded after a visit', rate: true },
  gets: { label: 'Downloads a day', rate: false },
};

/**
 * Did it work? Every listing or release change the user applied, with the
 * funnel and keyword ranks in the two weeks before vs the days since. It is a
 * before/after reading, so it says "since", never "because of".
 */
export function ChangeImpact({ app }: { app: App }) {
  const q = useAsoImpact(app.id);
  const [all, setAll] = useState(false);
  const changes = q.data?.changes ?? [];
  const shown = all ? changes : changes.slice(0, SHOWN);
  return (
    <Panel
      labelledBy="aso-did"
      level={4}
      title="Changes you applied"
      hint="Each change you applied to the listing or shipped, two weeks before vs the days since. Search moves for many reasons, so read this as a hint, not proof."
    >
      {q.isPending ? (
        <div
          aria-busy="true"
          aria-label="Loading changes"
          className="mt-4 h-24 animate-pulse rounded-[16px] bg-fg/[0.05] motion-reduce:animate-none"
        />
      ) : q.isError ? (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          Couldn’t compare your changes. Try Check now.
        </p>
      ) : changes.length === 0 ? (
        <p className="mt-4 text-[13px] text-fg-muted">
          Nothing applied in the last 90 days. When you change the listing or ship a version through
          Daybreak, how search and downloads moved afterwards shows up here.
        </p>
      ) : (
        <>
          <ol className="mt-4 flex flex-col divide-y divide-border">
            {shown.map((c) => (
              <ImpactRow key={c.planId} c={c} needsAnalytics={q.data?.setup !== 'ready'} />
            ))}
          </ol>
          {changes.length > SHOWN && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-2"
              aria-expanded={all}
              onClick={() => setAll((v) => !v)}
            >
              {all ? 'Show fewer' : `Show ${changes.length - SHOWN} older`}
            </Button>
          )}
        </>
      )}
    </Panel>
  );
}

const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

function ImpactRow({ c, needsAnalytics }: { c: Impact; needsAnalytics: boolean }) {
  const v = verdictOf(c, needsAnalytics);
  const comparable = c.verdict !== 'no_data';
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="min-w-0 flex-1 text-[13.5px] font-medium">{c.title}</p>
        <p className="text-[12px] text-fg-muted tabular-nums">Applied {day(c.date)}</p>
      </div>
      <p className="flex items-center gap-2 text-[13px]">
        <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', v.dot)} />
        <span className="font-medium">{v.text}</span>
      </p>
      {comparable && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @3xl:grid-cols-4">
          {c.metrics.map((m) => (
            <Metric key={m.key} m={m} />
          ))}
        </dl>
      )}
      {c.ranks && <Ranks r={c.ranks} />}
      {(c.overlaps || c.note) && (
        <p className="max-w-[72ch] text-[12px] text-fg-muted">
          {c.overlaps && 'Another change landed within two weeks, so their effects overlap. '}
          {c.note}
        </p>
      )}
    </li>
  );
}

function verdictOf(c: Impact, needsAnalytics: boolean): { text: string; dot: string } {
  const gets = c.metrics.find((m) => m.key === 'gets')?.change ?? null;
  const pct = gets === null ? '' : ` ${Math.round(Math.abs(gets) * 100)}%`;
  switch (c.verdict) {
    case 'better':
      return { text: `Downloads up${pct} since`, dot: 'bg-success' };
    case 'worse':
      return { text: `Downloads down${pct} since`, dot: 'bg-danger' };
    case 'flat':
      return { text: 'About the same since', dot: 'bg-fg/40' };
    case 'too_early':
      return {
        text: `Too early to tell: ${c.daysAfter} of 7 days of reports so far`,
        dot: 'bg-accent',
      };
    case 'no_data':
      return {
        text: needsAnalytics
          ? 'Turn on App Store analytics above to see what changed'
          : 'No analytics reports around this date',
        dot: 'bg-fg/20',
      };
  }
}

const show = (v: number | null, isRate: boolean) =>
  v === null ? '–' : isRate ? `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%` : compact(Math.round(v));

function Metric({ m }: { m: ImpactMetric }) {
  const meta = METRICS[m.key];
  const pct = m.change === null ? null : Math.round(m.change * 100);
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-fg-muted">{meta.label}</dt>
      <dd className="mt-0.5 text-[13px] tabular-nums">
        {show(m.before, meta.rate)}
        <span aria-hidden="true" className="px-1 text-fg-muted">
          →
        </span>
        <span className="sr-only"> before, now </span>
        <span className="font-medium">{show(m.after, meta.rate)}</span>
        {pct !== null && pct !== 0 && (
          <span className={cn('ml-1.5 text-[12px]', pct > 0 ? 'text-success' : 'text-danger')}>
            {pct > 0 ? '+' : '−'}
            {Math.abs(pct)}%
          </span>
        )}
      </dd>
    </div>
  );
}

const pos = (r: number | null) => (r === null ? 'not ranked' : `#${r}`);

function Ranks({ r }: { r: NonNullable<Impact['ranks']> }) {
  return (
    <p className="text-[12.5px] text-fg-muted">
      <span className="text-fg">Tracked keywords:</span> {r.improved} up, {r.worse} down, {r.same}{' '}
      about the same
      {r.movers.length > 0 && (
        <>
          {' · '}
          {r.movers.map((m, i) => (
            <span key={m.keyword}>
              {i > 0 && ', '}“{m.keyword}” {pos(m.before)} → {pos(m.after)}
            </span>
          ))}
        </>
      )}
    </p>
  );
}
