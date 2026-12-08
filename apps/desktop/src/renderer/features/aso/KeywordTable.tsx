import { useState, type ReactNode } from 'react';
import type { AsoKeywords, TermPopularity } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { ZONES, zoneOf } from './parts';
import { KeywordRow } from './KeywordRow';
import {
  arrange,
  FIRST_DIR,
  type Filter,
  type Sort,
  type SortKey,
  ADVICE,
  verdictsIn,
} from './keyword-table';

// Rank ranges, not invented zone names: the numbers explain themselves.
const FILTER_NAMES: Record<Filter, string> = {
  all: 'All',
  top: 'Top 10',
  close: '11–30',
  back: '31–200',
  none: 'Not ranking',
};

/**
 * Every tracked term in one sortable table: how searched it is, how hard it
 * looks, where you rank, how that moved and who is #1. A row opens to show
 * the whole top 10.
 */
export function KeywordTable({
  k,
  me,
  popularity,
  onRemove,
  onPush,
  toolbar,
}: {
  k: AsoKeywords;
  me: string | null;
  /** Apple Ads popularity by term; null hides the column (not connected). */
  popularity: Map<string, TermPopularity> | null;
  onRemove: (term: string) => void;
  onPush: (term: string) => void;
  /** Shown at the end of the filter row (the add-a-term box). */
  toolbar?: ReactNode;
}) {
  const [sort, setSort] = useState<Sort>({ key: 'rank', dir: 'asc' });
  const [filter, setFilter] = useState<Filter>('all');
  const checked = k.keywords.filter((r) => r.checkedOn !== null);
  const rows = arrange(checked, { sort, filter, me, popularity });
  const count = (f: Filter) =>
    f === 'all' ? checked.length : checked.filter((r) => zoneOf(r.rank) === f).length;
  const pending = k.keywords.filter((r) => r.checkedOn === null);
  const verdicts = verdictsIn(checked, me, popularity);

  const header = (key: SortKey, label: string, tip: string, className?: string) => {
    const active = sort.key === key;
    return (
      <th
        scope="col"
        aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
        className={cn('px-2 py-1.5 text-left font-medium', className)}
      >
        <Button
          variant="ghost"
          size="sm"
          tooltip={tip}
          onClick={() =>
            setSort(
              active
                ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
                : { key, dir: FIRST_DIR[key] },
            )
          }
          className={cn(
            '-mx-2 h-6 px-2 text-[11.5px] font-medium',
            active ? 'text-fg' : 'text-fg-muted',
          )}
        >
          {label}
          <span aria-hidden="true" className={cn('w-2', active ? '' : 'opacity-0')}>
            {sort.dir === 'asc' ? '↑' : '↓'}
          </span>
        </Button>
      </th>
    );
  };

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div role="group" aria-label="Show terms" className="flex flex-1 flex-wrap gap-1">
          {(['all', 'top', 'close', 'back', 'none'] as const).map((f) => {
            const zone = ZONES.find((z) => z.zone === f);
            return (
              <Button
                key={f}
                size="sm"
                variant={filter === f ? 'secondary' : 'ghost'}
                aria-pressed={filter === f}
                {...(zone ? { tooltip: zone.hint } : {})}
                onClick={() => setFilter(f)}
              >
                {zone && (
                  <span aria-hidden="true" className={cn('size-1.5 rounded-full', zone.dot)} />
                )}
                {FILTER_NAMES[f]}
                <span className="text-fg-muted tabular-nums">{count(f)}</span>
              </Button>
            );
          })}
        </div>
        {toolbar}
      </div>

      <div className="mt-3 overflow-x-auto rounded-xl border border-border">
        <table className="w-full border-collapse text-[13px]">
          <caption className="sr-only">Tracked search terms</caption>
          <thead className="border-b border-border bg-surface-1/60">
            <tr>
              <td className="w-9" />
              {header('keyword', 'Search term', 'Sort by name')}
              {header(
                'rank',
                'Your rank',
                'Your place today, and the move over 7 days',
                'text-right',
              )}
              <th
                scope="col"
                className="hidden px-2 py-1.5 text-left text-[11.5px] font-medium text-fg-muted @3xl:table-cell"
              >
                30 days
              </th>
              {popularity &&
                header(
                  'popularity',
                  'Popularity',
                  'How often people search it, from Apple Ads (1–5)',
                )}
              {header(
                'competition',
                'Competition',
                'Estimate from how many ratings the top 10 apps have',
              )}
              <th
                scope="col"
                className="hidden px-2 py-1.5 text-left text-[11.5px] font-medium text-fg-muted @4xl:table-cell"
              >
                #1 today
              </th>
              {header(
                'advice',
                'What to do',
                'From popularity, competition and your rank. Open a row for why',
                'pr-3 text-right',
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <KeywordRow
                key={r.keyword}
                row={r}
                me={me}
                popularity={popularity ? (popularity.get(r.keyword) ?? 'unlisted') : null}
                columns={popularity ? 8 : 7}
                onRemove={() => onRemove(r.keyword)}
                onPush={() => onPush(r.keyword)}
              />
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="px-4 py-6 text-center text-[12.5px] text-fg-muted">
            {checked.length === 0 ? 'No ranks yet.' : `No terms in “${FILTER_NAMES[filter]}”.`}
          </p>
        )}
      </div>
      {verdicts.length > 0 && (
        <dl className="mt-3 grid gap-x-4 gap-y-1 text-[12px] text-fg-muted @2xl:grid-cols-2">
          {verdicts.map((v) => (
            <div key={v} className="flex gap-1.5">
              <dt className="inline-flex shrink-0 items-center gap-1.5 font-medium text-fg">
                <span aria-hidden="true" className={cn('size-1.5 rounded-full', ADVICE[v].dot)} />
                {ADVICE[v].label}:
              </dt>
              <dd>{ADVICE[v].meaning}</dd>
            </div>
          ))}
        </dl>
      )}
      {pending.length > 0 && (
        <p className="mt-2 text-[12.5px] text-fg-muted">
          Checking {pending.map((r) => `“${r.keyword}”`).join(', ')}…
        </p>
      )}
    </div>
  );
}
