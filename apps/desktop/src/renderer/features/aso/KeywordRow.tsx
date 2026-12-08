import { Fragment, useId, useState, type ReactNode } from 'react';
import type { KeywordRank, TermPopularity } from '@daybreak/contracts';
import { Button, IconButton, cn } from '@daybreak/ui';
import { ChevronIcon, CloseIcon } from '../../icons';
import { compact, zoneOf } from './parts';
import { AppIcon } from './AppIcon';
import { PopularityMeter } from './Popularity';
import { ADVICE, adviceFor, COMPETITION, competitionOf, trendPoints } from './keyword-table';

const cell = 'px-2 py-2 align-middle';

/** One tracked term in the keyword table; opens to the reason and its full top 10. */

export function KeywordRow({
  row,
  me,
  popularity,
  columns,
  onRemove,
  onPush,
}: {
  row: KeywordRank;
  me: string | null;
  popularity: TermPopularity | 'unlisted' | null;
  columns: number;
  onRemove: () => void;
  onPush: () => void;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  // Top-10 ranks read darker than the rest; no extra dot needed.
  const zone = zoneOf(row.rank);
  const competition = competitionOf(row, me);
  const level =
    popularity === null ? null : popularity === 'unlisted' ? 0 : (popularity.popularity ?? 0);
  const advice = adviceFor(row, competition, level);
  const first = row.top[0];
  return (
    <Fragment>
      <tr className="hover:bg-fg/[0.02]">
        <td className="pl-1.5">
          <IconButton
            label={
              open ? `Hide results for “${row.keyword}”` : `Show who ranks for “${row.keyword}”`
            }
            size="sm"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((o) => !o)}
          >
            <span className={cn('inline-flex [&>svg]:size-4', open ? '' : '-rotate-90')}>
              <ChevronIcon />
            </span>
          </IconButton>
        </td>
        <th scope="row" className={cn(cell, 'max-w-[220px] truncate text-left font-medium')}>
          {row.keyword}
        </th>
        <td className={cn(cell, 'text-right whitespace-nowrap')}>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={cn(
                'text-[14px] tabular-nums',
                zone === 'top' ? 'font-bold text-fg' : 'font-semibold text-fg-muted',
              )}
            >
              {row.rank === null ? '–' : `#${row.rank}`}
            </span>
            {row.rank === null && <span className="sr-only">not in the top 200</span>}
            <span className="w-8 text-left text-[11.5px] font-medium tabular-nums">
              <ChangeText change={row.change} />
            </span>
          </span>
        </td>
        <td className={cn(cell, 'hidden @3xl:table-cell')}>
          <Trend history={row.history} />
        </td>
        {popularity && (
          <td className={cell}>
            <PopularityMeter p={popularity} />
          </td>
        )}
        <td className={cn(cell, 'text-[12.5px]')}>
          {competition ? (
            // Plain words: the advice column already carries the row's one colored mark.
            <span className="text-fg-muted">{COMPETITION[competition].label}</span>
          ) : (
            <span className="text-fg-muted">–</span>
          )}
        </td>
        <td className={cn(cell, 'hidden max-w-[180px] truncate text-[12.5px] @4xl:table-cell')}>
          {first ? (
            <span className="inline-flex max-w-full items-center gap-2 align-middle">
              <AppIcon url={first.iconUrl} name={first.name} size={20} />
              {first.id === me ? (
                <span className="font-semibold text-accent">You</span>
              ) : (
                <span className="truncate text-fg-muted">{first.name}</span>
              )}
            </span>
          ) : (
            <span className="text-fg-muted">–</span>
          )}
        </td>
        <td className={cn(cell, 'pr-3 text-right text-[12.5px] font-medium whitespace-nowrap')}>
          {advice.verdict === 'push' ? (
            <Button
              size="sm"
              variant="primary"
              tooltip="Draft a listing change that adds this term"
              onClick={onPush}
              className="-my-1 h-7 px-2.5"
            >
              Push <span className="sr-only">“{row.keyword}”</span>
            </Button>
          ) : (
            <Dotted dot={ADVICE[advice.verdict].dot}>{ADVICE[advice.verdict].label}</Dotted>
          )}
        </td>
      </tr>
      {open && (
        <tr id={panelId}>
          <td colSpan={columns} className="bg-surface-1/60 px-4 py-3">
            <div className="flex flex-wrap items-start gap-3">
              <p className="min-w-0 flex-1 text-[12.5px]">
                <span className="font-semibold">{ADVICE[advice.verdict].label}:</span> {advice.why}
              </p>
              <Button size="sm" variant="ghost" onClick={onRemove} className="-my-1">
                <span aria-hidden="true" className="[&>svg]:size-3.5">
                  <CloseIcon />
                </span>
                Stop tracking <span className="sr-only">“{row.keyword}”</span>
              </Button>
            </div>
            <TopResults row={row} me={me} />
          </td>
        </tr>
      )}
    </Fragment>
  );
}

function Dotted({ dot, children }: { dot: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={cn('size-1.5 rounded-full', dot)} />
      {children}
    </span>
  );
}

function ChangeText({ change }: { change: number | null }) {
  if (change === null) return <span className="text-fg-muted">–</span>;
  if (change === 0) return <span className="text-fg-muted">same</span>;
  return (
    <span className={change > 0 ? 'text-success' : 'text-danger'}>
      {change > 0 ? '▲' : '▼'}
      {Math.abs(change)}
      <span className="sr-only">{change > 0 ? ' places up' : ' places down'}</span>
    </span>
  );
}

function Trend({ history }: { history: KeywordRank['history'] }) {
  const points = trendPoints(history, 72, 22);
  const end = points?.split(' ').at(-1)?.split(',').map(Number);
  const last = end && end.length === 2 ? { x: end[0], y: end[1] } : null;
  const ranks = history.flatMap((h) => (h.rank === null ? [] : [h.rank]));
  if (!points) return <span className="text-[12px] text-fg-muted">–</span>;
  const from = history[0]?.rank;
  const to = history.at(-1)?.rank;
  const say = (r: number | null | undefined) => (r ? `#${r}` : 'not ranked');
  return (
    <svg
      role="img"
      aria-label={`${history.length} days: ${say(from)} to ${say(to)}, best ${ranks.length ? `#${Math.min(...ranks)}` : 'not ranked'}`}
      width="72"
      height="22"
      viewBox="0 0 72 22"
      className="overflow-visible"
    >
      {last && <circle cx={last.x} cy={last.y} r="2.5" className="fill-accent" />}
      <polyline
        points={points}
        fill="none"
        className="stroke-accent"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TopResults({ row, me }: { row: KeywordRank; me: string | null }) {
  return (
    <>
      <p className="mt-3 text-[12px] text-fg-muted">Top results for “{row.keyword}”</p>
      <ol className="mt-2 grid gap-x-6 gap-y-1 text-[12.5px] @xl:grid-cols-2">
        {row.top.map((a, i) => (
          <li
            key={a.id}
            className={cn(
              'flex items-center gap-2 py-0.5',
              a.id === me && 'font-semibold text-accent',
            )}
          >
            <span className="w-5 text-right text-fg-muted tabular-nums">{i + 1}</span>
            <AppIcon url={a.iconUrl} name={a.name} size={20} />
            <span className="min-w-0 flex-1 truncate">
              {a.id === me ? `${a.name} (you)` : a.name}
            </span>
            <span className="text-[11.5px] text-fg-muted tabular-nums">
              {a.rating !== null ? `${a.rating.toFixed(1)}★ ` : ''}
              {compact(a.ratings)}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
