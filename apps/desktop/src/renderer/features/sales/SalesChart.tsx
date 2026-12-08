import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import type { SalesDay } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';

export interface ChartPoint {
  date: string;
  /** null = no report for this day (not zero). */
  value: number | null;
  /** Lines under the value in the tooltip. */
  detail?: string[];
}

const fmtDay = (d: string, long = false) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(long ? { weekday: 'short' } : {}),
  });

/** Something the user changed on a day, drawn as a line through that day's bar. */
export interface ChartMarker {
  date: string;
  label: string;
}

/** 0, then three "nice" ticks up to at least max. */
function ticks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  return [0, step, step * 2, step * 3];
}

/**
 * One series of daily bars. Bars are thin, round only at the data end, and
 * separated by a surface gap. Days without a report get a dashed stub so they
 * never read as zero. Hover or arrow keys show the exact value.
 */
export function SalesChart({
  label,
  points,
  format,
  formatAxis = format,
  markers = [],
  fill = false,
}: {
  /** What the bars are, e.g. "First-time downloads per day". */
  label: string;
  points: ChartPoint[];
  format: (v: number) => string;
  formatAxis?: (v: number) => string;
  /** Your own store changes, to line up against the numbers. */
  markers?: ChartMarker[];
  /** Grow the plot to the parent's height (at least 180px), e.g. beside a taller card. */
  fill?: boolean;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const id = useId();
  const max = Math.max(0, ...points.map((p) => p.value ?? 0));
  const scale = ticks(max);
  const top = scale.at(-1) ?? 1;
  const dense = points.length > 45;
  const shown = active !== null ? points[active] : undefined;
  const marksOn = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const x of markers) m.set(x.date, [...(m.get(x.date) ?? []), x.label]);
    return m;
  }, [markers]);
  const shownMarks = shown ? (marksOn.get(shown.date) ?? []) : [];
  const visibleMarks = points.filter((p) => marksOn.has(p.date)).length;

  const summary = useMemo(() => {
    const have = points.filter((p) => p.value !== null);
    if (have.length === 0) return `${label}: no reports yet.`;
    const best = have.reduce((a, b) => ((b.value ?? 0) > (a.value ?? 0) ? b : a));
    const marks = points.filter((p) => marksOn.has(p.date)).length;
    return `${label}, ${fmtDay(points[0]?.date ?? '')} to ${fmtDay(points.at(-1)?.date ?? '')}. Highest ${format(best.value ?? 0)} on ${fmtDay(best.date)}. ${points.length - have.length} days without a report.${marks ? ` ${marks} ${marks === 1 ? 'day has' : 'days have'} one of your changes marked.` : ''}`;
  }, [points, label, format, marksOn]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const d = e.key === 'ArrowRight' ? 1 : -1;
      setActive((i) => Math.min(points.length - 1, Math.max(0, (i ?? points.length) + d)));
    } else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(points.length - 1);
    else if (e.key === 'Escape') setActive(null);
  };

  const labelIdx = new Set([0, Math.floor((points.length - 1) / 2), points.length - 1]);

  return (
    <figure className={cn('m-0', fill && 'flex min-h-0 flex-1 flex-col')}>
      {table ? (
        <div className="relative max-h-[260px] overflow-y-auto rounded-xl border border-border">
          <table className="w-full text-[12.5px]">
            <caption className="sr-only">{label}</caption>
            <thead className="sticky top-0 bg-card text-left text-fg-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Day</th>
                <th className="px-3 py-2 text-right font-medium">{label}</th>
                {visibleMarks > 0 && <th className="px-3 py-2 font-medium">Your changes</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[...points].reverse().map((p) => (
                <tr key={p.date}>
                  <td className="px-3 py-1.5">{fmtDay(p.date, true)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {p.value === null ? (
                      <span className="text-fg-muted">No report</span>
                    ) : (
                      format(p.value)
                    )}
                  </td>
                  {visibleMarks > 0 && (
                    <td className="px-3 py-1.5 text-fg-muted">
                      {(marksOn.get(p.date) ?? []).join(', ')}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={cn('flex gap-3', fill && 'min-h-0 flex-1')}>
          {/* Y axis: recessive, right-aligned, in text ink. The spacer matches the day labels. */}
          <div aria-hidden="true" className="flex w-12 shrink-0 flex-col">
            <div
              className={cn(
                'relative text-right text-[11px] text-fg-muted tabular-nums',
                fill ? 'min-h-[180px] flex-1' : 'h-[180px]',
              )}
            >
              {scale.map((t) => (
                <span
                  key={t}
                  className="absolute right-0 -translate-y-1/2"
                  style={{ top: `${100 - (t / top) * 100}%` }}
                >
                  {formatAxis(t)}
                </span>
              ))}
            </div>
            <div className="mt-2 h-4 shrink-0" />
          </div>

          <div className="flex min-w-0 flex-1 flex-col">
            <div
              role="img"
              aria-label={summary}
              aria-describedby={`${id}-readout`}
              tabIndex={0}
              onKeyDown={onKey}
              onBlur={() => setActive(null)}
              onMouseLeave={() => setActive(null)}
              className={cn(
                'relative rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                fill ? 'min-h-[180px] flex-1' : 'h-[180px]',
              )}
            >
              {scale.map((t) => (
                <div
                  key={t}
                  aria-hidden="true"
                  className={cn(
                    'absolute inset-x-0 border-t',
                    t === 0 ? 'border-fg/20' : 'border-dashed border-fg/[0.07]',
                  )}
                  style={{ top: `${100 - (t / top) * 100}%` }}
                />
              ))}
              <div className={cn('absolute inset-0 flex items-end', dense ? 'gap-px' : 'gap-0.5')}>
                {points.map((p, i) => {
                  const h = p.value === null ? 0 : (p.value / top) * 100;
                  return (
                    <div
                      key={p.date}
                      aria-hidden="true"
                      onMouseEnter={() => setActive(i)}
                      className="relative flex h-full min-w-0 flex-1 items-end"
                    >
                      {marksOn.has(p.date) && (
                        <span className="absolute inset-y-0 left-1/2 border-l border-dashed border-accent/70">
                          <span className="absolute -top-1 -left-[4.5px] size-2 rounded-full bg-accent" />
                        </span>
                      )}
                      {p.value === null ? (
                        <span className="mb-px h-px w-full border-t border-dashed border-fg/30" />
                      ) : (
                        <span
                          className={cn(
                            // Thin marks: a slot can be wide, the bar stays slim.
                            'mx-auto w-full max-w-[14px] bg-chart-1',
                            dense ? 'rounded-t-[2px]' : 'rounded-t-[4px]',
                            active !== null && active !== i && 'opacity-45',
                          )}
                          // A nonzero day always shows at least a sliver.
                          style={{ height: p.value > 0 ? `max(${h}%, 2px)` : '0' }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              {shown && active !== null && (
                <div
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute top-0 z-10 min-w-[140px] rounded-lg bg-[var(--tooltip)] px-3 py-2 text-[12px] text-[var(--tooltip-foreground)] shadow-lg',
                    active > points.length / 2 ? '-translate-x-full' : '',
                  )}
                  style={{
                    left: `${((active + (active > points.length / 2 ? 0 : 1)) / points.length) * 100}%`,
                  }}
                >
                  <p className="opacity-75">{fmtDay(shown.date, true)}</p>
                  <p className="mt-0.5 text-[14px] font-semibold tabular-nums">
                    {shown.value === null ? 'No report from Apple' : format(shown.value)}
                  </p>
                  {shown.value !== null &&
                    shown.detail?.map((d) => (
                      <p key={d} className="opacity-80 tabular-nums">
                        {d}
                      </p>
                    ))}
                  {shownMarks.map((m) => (
                    <p key={m} className="mt-1 flex max-w-[240px] items-start gap-1.5">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />
                      <span>You: {m}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
            <div aria-hidden="true" className="relative mt-2 h-4 text-[11px] text-fg-muted">
              {points.map((p, i) =>
                labelIdx.has(i) ? (
                  <span
                    key={p.date}
                    className={cn(
                      'absolute whitespace-nowrap',
                      i === 0
                        ? ''
                        : i === points.length - 1
                          ? '-translate-x-full'
                          : '-translate-x-1/2',
                    )}
                    style={{
                      left: `${i === points.length - 1 ? 100 : ((i + 0.5) / points.length) * 100}%`,
                    }}
                  >
                    {fmtDay(p.date)}
                  </span>
                ) : null,
              )}
            </div>
          </div>
        </div>
      )}
      <figcaption className="mt-3 flex items-center gap-3 text-[12px] text-fg-muted">
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block w-3 border-t border-dashed border-fg/40"
          />
          No report yet (not zero)
        </span>
        {visibleMarks > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-3 border-l border-dashed border-accent"
            />
            Your changes
          </span>
        )}
        <span id={`${id}-readout`} aria-live="polite" className="sr-only">
          {shown
            ? `${fmtDay(shown.date, true)}: ${shown.value === null ? 'no report' : format(shown.value)}${shownMarks.length ? `. You changed: ${shownMarks.join(', ')}` : ''}`
            : 'Use the left and right arrow keys to read each day.'}
        </span>
        <Button
          variant="ghost"
          size="sm"
          aria-pressed={table}
          className="ml-auto h-7 px-2 text-[12px]"
          onClick={() => setTable((t) => !t)}
        >
          {table ? 'Show chart' : 'Show as table'}
        </Button>
      </figcaption>
    </figure>
  );
}

export const pointsFrom = (
  days: SalesDay[],
  pick: (m: NonNullable<SalesDay['metrics']>) => number,
  detail?: (m: NonNullable<SalesDay['metrics']>) => string[],
): ChartPoint[] =>
  days.map((d) => ({
    date: d.date,
    value: d.metrics ? pick(d.metrics) : null,
    ...(d.metrics && detail ? { detail: detail(d.metrics) } : {}),
  }));
