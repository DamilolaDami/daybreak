import type { DailyBrief } from '@daybreak/contracts';
import { Button, IconButton } from '@daybreak/ui';
import { RefreshIcon, SparkIcon } from '../../icons';

const greeting = (now: Date) => {
  const h = now.getHours();
  return h < 5 ? 'Up early' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};
const time = (ms: number) =>
  new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/**
 * The opening of the brief: a sunrise wash, the day in one headline and one
 * sentence. Decoration is aria-hidden; nothing animates beyond opacity.
 */
export function BriefHero({
  brief: b,
  refreshing,
  onRefresh,
  onAsk,
}: {
  brief: DailyBrief;
  refreshing: boolean;
  onRefresh: () => void;
  onAsk: () => void;
}) {
  const now = new Date();
  return (
    <header className="relative isolate overflow-hidden rounded-[28px] border border-border bg-card px-10 pt-10 pb-8 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_24px_48px_-32px_rgb(0_0_0/0.25)]">
      {/* Sunrise: a warm glow rising from the bottom right, and a soft horizon. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background: [
            'radial-gradient(60% 85% at 88% 118%, color-mix(in oklab, var(--accent) 38%, transparent) 0%, transparent 62%)',
            'radial-gradient(40% 55% at 70% 120%, color-mix(in oklab, var(--chart-1) 26%, transparent) 0%, transparent 70%)',
            'radial-gradient(70% 60% at 100% 0%, color-mix(in oklab, var(--accent) 10%, transparent) 0%, transparent 70%)',
          ].join(', '),
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -bottom-40 -z-10 size-[360px] rounded-full opacity-70 blur-[2px]"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, color-mix(in oklab, var(--accent) 55%, white) 0%, color-mix(in oklab, var(--accent) 30%, transparent) 45%, transparent 70%)',
        }}
      />

      <p className="text-[12.5px] font-semibold tracking-[0.08em] text-accent uppercase">
        {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
        <span className="text-fg-muted"> · Morning brief</span>
      </p>
      <p className="mt-5 text-[15px] font-medium text-fg-muted">{greeting(now)}.</p>
      <h1 className="mt-1 max-w-[22ch] text-[40px] leading-[1.05] font-bold tracking-[-0.035em] text-balance">
        {b.headline}.
      </h1>
      <p className="mt-4 max-w-[58ch] text-[17px] leading-[1.6] text-fg/75">
        {b.summary.map((r, i) =>
          r.strong ? (
            <strong
              key={i}
              className="font-semibold text-fg tabular-nums decoration-accent/50 decoration-2 underline-offset-4 [text-decoration-line:underline]"
            >
              {r.text}
            </strong>
          ) : (
            <span key={i}>{r.text}</span>
          ),
        )}
      </p>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={onAsk}>
          <span aria-hidden="true" className="[&>svg]:size-3.5">
            <SparkIcon />
          </span>
          Talk it through with the agent
        </Button>
        <span className="text-[12.5px] text-fg-muted">
          Written at {time(b.generatedAt)} · covers since {time(b.since)}
          {new Date(b.since).toDateString() !== new Date(b.generatedAt).toDateString() &&
            ' yesterday'}
        </span>
        <IconButton
          label="Write the brief again now"
          size="sm"
          tipSide="bottom"
          onClick={onRefresh}
          {...(refreshing ? { 'aria-busy': true } : {})}
        >
          <RefreshIcon />
        </IconButton>
      </div>
    </header>
  );
}
