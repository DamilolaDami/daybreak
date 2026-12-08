import type { AsoMarkets, Market } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { Flag } from './Flag';

export const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Diagonal stripes in the accent: "people are here, but the page isn't in their language". */
export const STRIPES =
  'bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--accent)_70%,transparent)_0_3px,color-mix(in_srgb,var(--accent)_28%,transparent)_3px_6px)]';

/** Shares of views: in their language, not, and countries Daybreak can't place. */
export function coverage(m: AsoMarkets) {
  const inLanguage = m.markets.filter((x) => x.language && x.localized);
  const missing = m.markets.filter((x) => !x.localized);
  const sum = (l: Market[]) => l.reduce((n, x) => n + x.share, 0);
  const listed = sum(m.markets);
  return {
    inLanguage: sum(inLanguage),
    missing: sum(missing),
    other: Math.max(0, 1 - listed) + sum(m.markets.filter((x) => !x.language)),
  };
}

/**
 * Every country as a slice of one bar, widest first, its flag inside when
 * there's room. Solid: the page is in their language. Striped: it isn't.
 * Decorative; the table below carries the same numbers for screen readers.
 */
export function CoverageStrip({ m }: { m: AsoMarkets }) {
  const known = m.markets.filter((x) => x.language);
  const { other } = coverage(m);
  return (
    <div aria-hidden="true" className="mt-5">
      <div className="flex h-9 gap-[3px] overflow-hidden rounded-xl">
        {known.map((x) => (
          <span
            key={x.territory}
            style={{ flexGrow: x.share, flexBasis: 0 }}
            className={cn(
              'flex min-w-[6px] items-center justify-center overflow-hidden',
              x.localized ? 'bg-accent/80' : STRIPES,
            )}
          >
            {x.share >= 0.04 && (
              <Flag code={x.code} className="h-3.5 w-5 shadow-[0_0_0_1.5px_var(--card)]" />
            )}
          </span>
        ))}
        {other > 0.005 && (
          <span style={{ flexGrow: other, flexBasis: 0 }} className="min-w-[6px] bg-fg/[0.08]" />
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[11.5px] text-fg-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-accent/80" />
          Page in their language
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className={cn('size-2.5 rounded-[3px]', STRIPES)} />
          Not in their language
        </span>
        {other > 0.005 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-fg/[0.08]" />
            Other countries
          </span>
        )}
      </div>
    </div>
  );
}

/** Two bars: how often visitors there download, against where the page is in their language. */
function Compare({ gap, base }: { gap: Market; base: number }) {
  const top = Math.max(gap.conversion ?? 0, base, 0.01);
  const bar = (label: string, v: number, striped: boolean) => (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
      <span className="text-[11.5px] text-fg-muted">{label}</span>
      <span className="text-[12.5px] font-semibold tabular-nums">{pct(v)}</span>
      <span
        aria-hidden="true"
        className="col-span-2 h-1.5 overflow-hidden rounded-full bg-fg/[0.06]"
      >
        <span
          className={cn('block h-full rounded-full', striped ? STRIPES : 'bg-accent/80')}
          style={{ width: `${Math.max(3, (v / top) * 100)}%` }}
        />
      </span>
    </div>
  );
  return (
    <div className="mt-4 flex flex-col gap-2.5">
      {bar(`Visitors in ${gap.name} who download`, gap.conversion ?? 0, true)}
      {bar('Where your page is in their language', base, false)}
    </div>
  );
}

/** One country worth translating for: who, how much traffic, what it costs, one action. */
export function GapCard({
  gap,
  base,
  onTranslate,
}: {
  gap: Market;
  base: number | null;
  onTranslate: () => void;
}) {
  return (
    <li className="flex flex-col rounded-2xl border border-border bg-surface-1/50 p-4">
      <div className="flex items-start gap-3">
        <Flag code={gap.code} className="mt-0.5 h-6 w-9 rounded-[4px]" />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">{gap.name}</p>
          <p className="text-[12px] text-fg-muted">
            {pct(gap.share)} of views · page not in {gap.language}
          </p>
        </div>
      </div>
      {gap.conversion !== null && base !== null ? (
        <Compare gap={gap} base={base} />
      ) : (
        <p className="mt-4 text-[12.5px] text-fg-muted">
          Too few visitors there yet to compare downloads.
        </p>
      )}
      <Button
        size="sm"
        variant="secondary"
        tooltip="The agent drafts it as a plan; nothing changes until you approve"
        onClick={onTranslate}
        className="mt-4 self-start"
      >
        Translate into {gap.language}
      </Button>
    </li>
  );
}
