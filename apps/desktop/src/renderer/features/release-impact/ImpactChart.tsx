import { useId, useState, type KeyboardEvent } from 'react';
import type { ReleaseImpact } from '@daybreak/contracts';
import { formatCount } from '../../lib/money';
import { shortDate } from './format';

const W = 720;
const H = 200;
const PAD = { top: 22, right: 8, bottom: 26, left: 8 };

const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

/**
 * Daily downloads across both periods, split by a release line. Missing days
 * are dashed stubs (never zero); dotted lines are each period's daily average
 * over the days that have a report. Arrow keys step through the days.
 */
export function ImpactChart({ report, noun }: { report: ReleaseImpact; noun: string }) {
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const days = report.days;
  const values = days.map((d) => d.downloads);
  const max = Math.max(1, ...values.map((v) => v ?? 0));
  const n = days.length;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(1, n);
  const bar = Math.max(2, Math.min(18, slot * 0.62));
  const x = (i: number) => PAD.left + slot * i + slot / 2;
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const split = days.findIndex((d) => d.period === 'after');
  const avg = (period: 'before' | 'after') =>
    mean(days.flatMap((d) => (d.period === period && d.downloads !== null ? [d.downloads] : [])));
  const beforeAvg = avg('before');
  const afterAvg = avg('after');
  const releaseX = PAD.left + slot * split;
  const shown = active === null ? null : days[active];

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const step = e.key === 'ArrowRight' ? 1 : -1;
      setActive((i) => Math.min(n - 1, Math.max(0, (i ?? (step > 0 ? -1 : n)) + step)));
    } else if (e.key === 'Escape') setActive(null);
  };
  const summary = `${noun} per day, ${shortDate(days[0]?.date ?? '')} to ${shortDate(days.at(-1)?.date ?? '')}. Release on ${shortDate(report.input.releasedOn)}. Average ${beforeAvg === null ? 'unknown' : formatCount(Math.round(beforeAvg))} a day before, ${afterAvg === null ? 'unknown' : formatCount(Math.round(afterAvg))} after, over reported days.`;

  return (
    <figure className="card relative p-5" aria-labelledby={`${id}-cap`}>
      <figcaption id={`${id}-cap`} className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="text-[13px] font-semibold">Daily {noun}</span>
        <span className="flex items-center gap-1.5 text-xs text-fg-muted">
          <span aria-hidden="true" className="impact-key impact-key-before" /> Before
        </span>
        <span className="flex items-center gap-1.5 text-xs text-fg-muted">
          <span aria-hidden="true" className="impact-key impact-key-after" /> After
        </span>
        <span className="flex items-center gap-1.5 text-xs text-fg-muted">
          <span aria-hidden="true" className="impact-key impact-key-avg" /> Daily average
        </span>
        <span className="ml-auto min-h-4 text-xs text-fg-muted tabular-nums" aria-live="polite">
          {shown
            ? `${shortDate(shown.date)}: ${shown.downloads === null ? (shown.pending ? 'not published yet' : 'no report') : formatCount(shown.downloads)}`
            : ''}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-3 block h-auto w-full overflow-visible rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        role="img"
        aria-label={summary}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
        onMouseLeave={() => setActive(null)}
      >
        <line
          x1={PAD.left}
          x2={W - PAD.right}
          y1={PAD.top + plotH}
          y2={PAD.top + plotH}
          className="stroke-border"
        />
        {split > 0 && (
          <rect
            x={releaseX}
            y={PAD.top - 6}
            width={W - PAD.right - releaseX}
            height={plotH + 6}
            className="impact-after-wash"
          />
        )}
        {days.map((d, i) => {
          const cx = x(i);
          const hit = (
            <rect
              key={`h${d.date}`}
              x={PAD.left + slot * i}
              y={PAD.top}
              width={slot}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setActive(i)}
            />
          );
          if (d.downloads === null)
            return (
              <g key={d.date}>
                <line
                  x1={cx}
                  x2={cx}
                  y1={PAD.top + plotH - 10}
                  y2={PAD.top + plotH}
                  strokeDasharray="2 2"
                  strokeWidth={Math.min(bar, 3)}
                  className={active === i ? 'stroke-fg' : 'stroke-fg-muted/50'}
                />
                {hit}
              </g>
            );
          const top = y(d.downloads);
          const h = Math.max(1.5, PAD.top + plotH - top);
          return (
            <g key={d.date}>
              <rect
                x={cx - bar / 2}
                y={PAD.top + plotH - h}
                width={bar}
                height={h}
                rx={Math.min(3, bar / 2)}
                className={d.period === 'after' ? 'impact-bar-after' : 'impact-bar-before'}
                opacity={active === null || active === i ? 1 : 0.55}
              />
              {hit}
            </g>
          );
        })}
        {beforeAvg !== null && split > 0 && (
          <line
            x1={PAD.left}
            x2={releaseX}
            y1={y(beforeAvg)}
            y2={y(beforeAvg)}
            className="impact-avg"
          />
        )}
        {afterAvg !== null && (
          <line
            x1={releaseX}
            x2={W - PAD.right}
            y1={y(afterAvg)}
            y2={y(afterAvg)}
            className="impact-avg"
          />
        )}
        {split > 0 && (
          <g>
            <line
              x1={releaseX}
              x2={releaseX}
              y1={PAD.top - 10}
              y2={PAD.top + plotH}
              className="impact-release-line"
            />
            <text x={releaseX + 6} y={PAD.top - 2} className="impact-release-label">
              {report.input.version ? `v${report.input.version}` : 'Release'}
            </text>
          </g>
        )}
        <text x={PAD.left} y={H - 6} className="impact-axis">
          {shortDate(days[0]?.date ?? '')}
        </text>
        <text x={releaseX} y={H - 6} textAnchor="middle" className="impact-axis">
          {shortDate(report.input.releasedOn)}
        </text>
        <text x={W - PAD.right} y={H - 6} textAnchor="end" className="impact-axis">
          {shortDate(days.at(-1)?.date ?? '')}
        </text>
      </svg>
      <table className="sr-only">
        <caption>{noun} per day</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Period</th>
            <th scope="col">{noun}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date}>
              <td>{shortDate(d.date, true)}</td>
              <td>{d.period}</td>
              <td>
                {d.downloads === null
                  ? d.pending
                    ? 'Not published yet'
                    : 'No report'
                  : formatCount(d.downloads)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
