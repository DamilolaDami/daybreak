import type { ReactNode } from 'react';
import { cn } from '@daybreak/ui';

/** 1,234 · 12.3K · 2.4M: big counts stay readable in tight spaces. */
export const compact = (v: number) =>
  v < 10_000
    ? v.toLocaleString()
    : new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(v);

/** "12.4%", or "–" when there's nothing to divide by. */
export const rate = (part: number, whole: number) =>
  whole > 0 ? `${((part / whole) * 100).toFixed(part / whole < 0.1 ? 1 : 0)}%` : '–';

export const change = (now: number, before: number) =>
  before > 0 ? Math.round(((now - before) / before) * 100) : null;

/** "+12%" / "−8%" in green or red; nothing when there's no baseline. */
export function Delta({ value, className }: { value: number | null; className?: string }) {
  if (value === null) return null;
  return (
    <span
      className={cn(
        'text-[12px] font-medium tabular-nums',
        value >= 0 ? 'text-success' : 'text-danger',
        className,
      )}
    >
      {value >= 0 ? '+' : '−'}
      {Math.abs(value)}%
    </span>
  );
}

/** Where a rank sits, in words a newcomer understands. */
export type Zone = 'top' | 'close' | 'back' | 'none';
export const zoneOf = (rank: number | null): Zone =>
  rank === null ? 'none' : rank <= 10 ? 'top' : rank <= 30 ? 'close' : 'back';
export const ZONES: { zone: Zone; title: string; hint: string; dot: string }[] = [
  {
    zone: 'top',
    title: 'On the first screen',
    hint: 'Top 10: people see you without scrolling',
    dot: 'bg-success',
  },
  {
    zone: 'close',
    title: 'Close',
    hint: '11–30: a listing tweak can lift these',
    dot: 'bg-accent',
  },
  {
    zone: 'back',
    title: 'Further back',
    hint: '31–200: few people scroll this far',
    dot: 'bg-fg/40',
  },
  {
    zone: 'none',
    title: 'Not ranking yet',
    hint: 'Not in the top 200 for this term',
    dot: 'bg-fg/20',
  },
];

/** A section card with a quiet tinted wash at the top left, like the brief. */
export function Panel({
  title,
  hint,
  action,
  wash = 'var(--accent)',
  children,
  className,
  labelledBy,
}: {
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
  wash?: string;
  children: ReactNode;
  className?: string;
  labelledBy: string;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      className={cn(
        'relative isolate overflow-hidden rounded-[22px] border border-border bg-card px-6 py-5',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background: `radial-gradient(90% 60% at 0% 0%, color-mix(in oklab, ${wash} 7%, transparent) 0%, transparent 70%)`,
        }}
      />
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 id={labelledBy} className="text-[15px] font-semibold tracking-[-0.01em]">
            {title}
          </h3>
          {hint && <p className="mt-0.5 max-w-[68ch] text-[12.5px] text-fg-muted">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
