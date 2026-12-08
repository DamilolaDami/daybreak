import { useId, useState } from 'react';
import type { App, ChangeImpact as Impact, ImpactMetric } from '@daybreak/contracts';
import { Button, IconButton, cn } from '@daybreak/ui';
import { ChevronIcon } from '../../icons';
import { useAsoImpact } from '../../lib/ipc';
import { compact, Panel } from './parts';

const SHOWN = 3;
/** Days of reports after a change before it is judged (matches core). */
const WINDOW = 7;

const METRICS: Record<ImpactMetric['key'], { label: string; rate: boolean }> = {
  impressions: { label: 'Seen a day', rate: false },
  pageViewRate: { label: 'Opened the page', rate: true },
  conversion: { label: 'Downloaded after a visit', rate: true },
  gets: { label: 'Downloads a day', rate: false },
};

/**
 * Every listing or release change the user applied, newest first, as a calm
 * timeline: one line each (when, what, the verdict, and one number), with
 * the full before/after behind Details. It is a before/after reading, so it
 * says "since", never "because of".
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
      hint="The two weeks before each change vs the days since. A hint, not proof: search moves for many reasons."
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
          <ol className="mt-5 flex flex-col">
            {shown.map((c, i) => (
              <ImpactRow
                key={c.planId}
                c={c}
                last={i === shown.length - 1}
                needsAnalytics={q.data?.setup !== 'ready'}
              />
            ))}
          </ol>
          {changes.length > SHOWN && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-1 ml-[72px]"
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

function ImpactRow({
  c,
  last,
  needsAnalytics,
}: {
  c: Impact;
  last: boolean;
  needsAnalytics: boolean;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const v = verdictOf(c, needsAnalytics);
  const gets = c.metrics.find((m) => m.key === 'gets');
  const hasDetails = c.verdict !== 'no_data' || c.ranks !== null || c.overlaps || c.note !== null;
  return (
    <li className="grid grid-cols-[52px_20px_minmax(0,1fr)]">
      <p className="pt-[3px] text-[12px] text-fg-muted tabular-nums" aria-hidden="true">
        {day(c.date)}
      </p>
      {/* The timeline: one dot per change, joined by a hairline. */}
      <div aria-hidden="true" className="flex flex-col items-center">
        <span className={cn('mt-[7px] size-2.5 shrink-0 rounded-full ring-4 ring-card', v.dot)} />
        {!last && <span className="-mb-[7px] w-px flex-1 bg-border" />}
      </div>
      <div className={cn('min-w-0 pl-3', last ? 'pb-1' : 'pb-6')}>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
          <div className="min-w-0 flex-1 basis-56">
            <p className="text-[14px] leading-6 font-medium">{c.title}</p>
            <p className="text-[13px] text-fg-muted">
              <span className="sr-only">Applied {day(c.date)}. </span>
              {v.text}
            </p>
          </div>
          {c.verdict === 'too_early' ? (
            <Progress days={c.daysAfter} />
          ) : (
            c.verdict !== 'no_data' && gets && <Headline m={gets} />
          )}
          {hasDetails && (
            <IconButton
              label={open ? `Hide details for “${c.title}”` : `Show details for “${c.title}”`}
              size="sm"
              tipAlign="end"
              aria-expanded={open}
              aria-controls={detailsId}
              onClick={() => setOpen((o) => !o)}
            >
              <span className={cn('inline-flex [&>svg]:size-4', open ? '' : '-rotate-90')}>
                <ChevronIcon />
              </span>
            </IconButton>
          )}
        </div>
        {open && (
          <div id={detailsId} className="mt-3">
            <Details c={c} />
          </div>
        )}
      </div>
    </li>
  );
}

function verdictOf(c: Impact, needsAnalytics: boolean): { text: string; dot: string } {
  const gets = c.metrics.find((m) => m.key === 'gets')?.change ?? null;
  const pct = gets === null ? '' : ` ${Math.round(Math.abs(gets) * 100)}%`;
  switch (c.verdict) {
    case 'better':
      return { text: `Downloads up${pct}`, dot: 'bg-success' };
    case 'worse':
      return { text: `Downloads down${pct}`, dot: 'bg-danger' };
    case 'flat':
      return { text: 'About the same', dot: 'bg-fg/40' };
    case 'too_early':
      return { text: 'Too early to tell', dot: 'bg-accent' };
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

/** The one number per row: downloads a day, before → since. */
function Headline({ m }: { m: ImpactMetric }) {
  return (
    <p className="text-right">
      <span className="block text-[11.5px] text-fg-muted">Downloads a day</span>
      <span className="text-[14px] tabular-nums">
        <span className="text-fg-muted">{show(m.before, false)}</span>
        <span aria-hidden="true" className="px-1 text-fg-muted">
          →
        </span>
        <span className="sr-only"> before, now </span>
        <span className="font-semibold">{show(m.after, false)}</span>
      </span>
    </p>
  );
}

/** How far into its first week of reports a change is, as seven short bars. */
function Progress({ days }: { days: number }) {
  const n = Math.min(WINDOW, days);
  return (
    <p className="text-right">
      <span className="block text-[11.5px] text-fg-muted">
        {n} of {WINDOW} days of reports
      </span>
      <span aria-hidden="true" className="mt-1.5 inline-flex gap-[3px]">
        {Array.from({ length: WINDOW }, (_, i) => (
          <span
            key={i}
            className={cn('h-1.5 w-3 rounded-[2px]', i < n ? 'bg-accent' : 'bg-fg/[0.12]')}
          />
        ))}
      </span>
    </p>
  );
}

const pos = (r: number | null) => (r === null ? 'not ranked' : `#${r}`);
const signed = (pct: number | null) =>
  pct === null ? '–' : pct === 0 ? 'same' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`;

/** Everything else, on request: the four numbers as a small table, keyword moves, caveats. */
function Details({ c }: { c: Impact }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surface-1/70 px-4 py-3">
      {c.verdict !== 'no_data' && (
        <table className="w-full text-[12.5px] tabular-nums">
          <caption className="sr-only">Before and since “{c.title}”</caption>
          <thead>
            <tr className="text-[11.5px] text-fg-muted">
              <td />
              <th scope="col" className="py-1 text-right font-medium">
                Before
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Since
              </th>
              <th scope="col" className="w-16 py-1 text-right font-medium">
                Change
              </th>
            </tr>
          </thead>
          <tbody>
            {c.metrics.map((m) => {
              const meta = METRICS[m.key];
              const pct = m.change === null ? null : Math.round(m.change * 100);
              return (
                <tr key={m.key} className="border-t border-border/60">
                  <th scope="row" className="py-1.5 text-left font-normal text-fg-muted">
                    {meta.label}
                  </th>
                  <td className="py-1.5 text-right text-fg-muted">{show(m.before, meta.rate)}</td>
                  <td className="py-1.5 text-right font-medium">{show(m.after, meta.rate)}</td>
                  <td
                    className={cn(
                      'py-1.5 text-right',
                      !pct ? 'text-fg-muted' : pct > 0 ? 'text-success' : 'text-danger',
                    )}
                  >
                    {signed(pct)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {c.ranks && (
        <p className="text-[12.5px] text-fg-muted">
          <span className="font-medium text-fg">Search terms:</span> {c.ranks.improved} up,{' '}
          {c.ranks.worse} down, {c.ranks.same} about the same
          {c.ranks.movers.length > 0 &&
            `. ${c.ranks.movers.map((m) => `“${m.keyword}” ${pos(m.before)} → ${pos(m.after)}`).join(', ')}`}
        </p>
      )}
      {(c.overlaps || c.note) && (
        <p className="text-[12px] text-fg-muted">
          {c.overlaps && 'Another change landed within two weeks, so their effects overlap. '}
          {c.note}
        </p>
      )}
    </div>
  );
}
