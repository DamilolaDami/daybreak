import type { AsoPopularity, TermPopularity } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { useUi } from '../../lib/ui-store';

const genre = (g: string) =>
  g
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' & ');

/** Popularity as five short bars; a term Apple doesn't list shows a dash. */
export function PopularityMeter({ p }: { p: TermPopularity | 'unlisted' }) {
  const level = p === 'unlisted' ? 0 : (p.popularity ?? 0);
  const label =
    level === 0
      ? 'Search popularity: below Apple’s top 500'
      : `Search popularity ${level} of 5${
          p !== 'unlisted' && p.rankInGenre && p.genre
            ? `, #${p.rankInGenre} in ${genre(p.genre)}`
            : ''
        }`;
  return (
    <span className="flex w-14 shrink-0 items-end gap-[3px]" role="img" aria-label={label}>
      {level === 0 ? (
        <span aria-hidden="true" className="text-[12px] text-fg-muted">
          –
        </span>
      ) : (
        [1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
            aria-hidden="true"
            className={cn('w-[5px] rounded-[1px]', n <= level ? 'bg-accent' : 'bg-fg/15')}
            style={{ height: `${4 + n * 2}px` }}
          />
        ))
      )}
    </span>
  );
}

const week = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/** Under the board: where popularity comes from, or how to turn it on (optional). */
export function PopularityNote({ pop }: { pop: AsoPopularity | undefined }) {
  const openSettings = useUi((s) => s.openSettings);
  if (!pop) return null;
  if (!pop.connected)
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-1/60 px-4 py-3">
        <p className="min-w-0 flex-1 text-[12.5px] text-fg-muted">
          <span className="font-medium text-fg">How often is each term searched?</span> Connect
          Apple Ads to see Apple’s own popularity score next to every term. Optional, and Daybreak
          only reads it.
        </p>
        <Button size="sm" variant="secondary" onClick={() => openSettings('keys')}>
          Connect Apple Ads
        </Button>
      </div>
    );
  if (pop.error)
    return (
      <p role="alert" className="mt-4 text-[12.5px] text-danger">
        Couldn’t read search popularity: {pop.error}
      </p>
    );
  return (
    <p className="mt-4 text-[12px] text-fg-muted">
      Bars show Apple’s search popularity, 1 to 5
      {pop.week ? `, for the week to ${week(pop.week)}` : ''}. A dash means Apple doesn’t list the
      term in any category’s top 500 in this storefront.
    </p>
  );
}
