import type { BriefApp, DailyBrief } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { PlanAppIcon, useAppLookup } from '../plans/plan-app';

const MOOD: Record<BriefApp['mood'], { label: string; dot: string }> = {
  up: { label: 'Up', dot: 'bg-success' },
  down: { label: 'Down', dot: 'bg-danger' },
  steady: { label: 'Steady', dot: 'bg-fg/35' },
  quiet: { label: 'Quiet', dot: 'bg-fg/20' },
};

/** 14 days of downloads as a thin line; gaps where Apple had no report. */
function Trend({ values, label }: { values: (number | null)[]; label: string }) {
  const have = values.filter((v): v is number => v !== null);
  if (have.length < 2) return <span className="w-[112px]" />;
  const max = Math.max(1, ...have);
  const w = 112;
  const h = 32;
  const x = (i: number) => (i / (values.length - 1)) * w;
  const y = (v: number) => h - 3 - (v / max) * (h - 6);
  let d = '';
  values.forEach((v, i) => {
    if (v === null) return;
    d += `${d && values[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
  });
  const lastI = values.reduce<number>((n, v, i) => (v !== null ? i : n), -1);
  const last = values[lastI];
  return (
    <svg role="img" aria-label={label} width={w} height={h} className="shrink-0 overflow-visible">
      <path
        d={d}
        fill="none"
        stroke="var(--chart-1)"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {last != null && (
        <circle
          cx={x(lastI)}
          cy={y(last)}
          r={3}
          fill="var(--chart-1)"
          stroke="var(--card)"
          strokeWidth={2}
        />
      )}
    </svg>
  );
}

/** What happened to each app, in a sentence, with a small trend. */
export function BriefStories({
  brief: b,
  onOpen,
}: {
  brief: DailyBrief;
  onOpen: (appId: string) => void;
}) {
  const appFor = useAppLookup();
  if (b.apps.length === 0) return null;
  return (
    <section aria-labelledby="overnight-heading">
      <h2 id="overnight-heading" className="mb-4 text-[20px] font-bold tracking-[-0.02em]">
        Since your last brief
      </h2>
      <ul className="overflow-hidden rounded-[22px] border border-border bg-card">
        {b.apps.map((a) => {
          const m = MOOD[a.mood];
          return (
            <li key={a.appId} className="border-b border-border last:border-b-0">
              <Button
                variant="ghost"
                onClick={() => onOpen(a.appId)}
                className={cn(
                  'h-auto w-full justify-start gap-4 rounded-none px-6 py-4 text-left font-normal whitespace-normal text-fg',
                  a.mood === 'quiet' && 'text-fg/70',
                )}
              >
                <PlanAppIcon app={appFor(a.appId)} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2.5">
                    <span className="truncate text-[14.5px] font-semibold">{a.name}</span>
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] text-fg-muted">
                      <span aria-hidden="true" className={cn('size-1.5 rounded-full', m.dot)} />
                      {m.label}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[13.5px] leading-[1.5] text-fg/70">
                    {a.story}
                  </span>
                </span>
                <Trend values={a.trend} label={`${a.name}: first-time downloads over two weeks`} />
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Kind words: the newest five-star reviews, quoted. */
export function BriefWins({ brief: b }: { brief: DailyBrief }) {
  const appFor = useAppLookup();
  if (b.wins.length === 0) return null;
  return (
    <section aria-labelledby="wins-heading">
      <h2 id="wins-heading" className="mb-4 text-[20px] font-bold tracking-[-0.02em]">
        Kind words
      </h2>
      <ul className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
        {b.wins.map((w, i) => (
          <li
            key={i}
            className="relative flex flex-col rounded-[22px] border border-border bg-card px-6 pt-5 pb-5"
          >
            <span
              aria-hidden="true"
              className="absolute top-2 right-5 text-[64px] leading-none font-bold text-accent/15"
            >
              ”
            </span>
            <span
              role="img"
              aria-label="5 out of 5 stars"
              className="text-[13px] tracking-[2px] text-accent"
            >
              ★★★★★
            </span>
            <blockquote className="mt-2 line-clamp-5 text-[15px] leading-[1.55] text-fg/85">
              {w.title && <span className="font-semibold text-fg">{w.title}. </span>}
              {w.body}
            </blockquote>
            <p className="mt-auto flex items-center gap-2 pt-4 text-[12.5px] text-fg-muted">
              <PlanAppIcon app={appFor(w.appId)} size={18} />
              {w.author ? `${w.author} · ` : ''}
              {w.appName}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
