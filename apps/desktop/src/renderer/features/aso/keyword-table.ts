import type { KeywordRank, TermPopularity } from '@daybreak/contracts';
import { zoneOf, type Zone } from './parts';

/**
 * How hard a term looks to rank for, from what we already have: the median
 * rating count of the other apps in its top 10. Apps with many ratings are
 * hard to pass. An estimate, and labelled as one in the UI.
 */
export type Competition = 'low' | 'medium' | 'high';
export const COMPETITION: Record<Competition, { label: string; dot: string; order: number }> = {
  low: { label: 'Low', dot: 'bg-success', order: 0 },
  medium: { label: 'Medium', dot: 'bg-accent', order: 1 },
  high: { label: 'High', dot: 'bg-danger', order: 2 },
};

export function competitionOf(row: KeywordRank, me: string | null): Competition | null {
  const counts = row.top
    .filter((a) => a.id !== me)
    .map((a) => a.ratings)
    .sort((a, b) => a - b);
  if (counts.length < 3) return null;
  const mid = Math.floor(counts.length / 2);
  const median =
    counts.length % 2 ? (counts[mid] ?? 0) : ((counts[mid - 1] ?? 0) + (counts[mid] ?? 0)) / 2;
  return median < 1_000 ? 'low' : median < 25_000 ? 'medium' : 'high';
}

export type SortKey = 'keyword' | 'popularity' | 'competition' | 'rank' | 'change' | 'advice';
export type Sort = { key: SortKey; dir: 'asc' | 'desc' };

/** The way each column reads best first: ranks low to high, popularity high to low. */
export const FIRST_DIR: Record<SortKey, Sort['dir']> = {
  keyword: 'asc',
  popularity: 'desc',
  competition: 'asc',
  rank: 'asc',
  change: 'desc',
  advice: 'asc',
};

export type Filter = Zone | 'all';

/**
 * Filter then sort. Rows without a value for the sorted column (not ranking,
 * no popularity yet) always go last, whichever way the column is sorted.
 */
export function arrange(
  rows: KeywordRank[],
  {
    sort,
    filter,
    me,
    popularity,
  }: {
    sort: Sort;
    filter: Filter;
    me: string | null;
    popularity: Map<string, TermPopularity> | null;
  },
): KeywordRank[] {
  const value = (r: KeywordRank): number | string | null => {
    switch (sort.key) {
      case 'keyword':
        return r.keyword;
      case 'popularity':
        return popularity?.get(r.keyword)?.popularity ?? null;
      case 'competition': {
        const c = competitionOf(r, me);
        return c === null ? null : COMPETITION[c].order;
      }
      case 'rank':
        return r.rank;
      case 'change':
        return r.change;
      case 'advice': {
        const p = popularity ? (popularity.get(r.keyword)?.popularity ?? 0) : null;
        return ADVICE[adviceFor(r, competitionOf(r, me), p).verdict].order;
      }
    }
  };
  const sign = sort.dir === 'asc' ? 1 : -1;
  return rows
    .filter((r) => filter === 'all' || zoneOf(r.rank) === filter)
    .map((r) => ({ r, v: value(r) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null)
        return a.v === b.v ? a.r.keyword.localeCompare(b.r.keyword) : a.v === null ? 1 : -1;
      const diff =
        typeof a.v === 'string' || typeof b.v === 'string'
          ? String(a.v).localeCompare(String(b.v))
          : a.v - b.v;
      return diff * sign || a.r.keyword.localeCompare(b.r.keyword);
    })
    .map(({ r }) => r);
}

/** Points for a 30-day rank line: better ranks higher, log scale like the rank track. */
export function trendPoints(history: KeywordRank['history'], w: number, h: number) {
  if (history.length < 2) return null;
  const y = (rank: number | null) =>
    rank === null ? h : (Math.log(rank) / Math.log(200)) * (h - 2) + 1;
  return history
    .map((p, i) => `${((i / (history.length - 1)) * w).toFixed(1)},${y(p.rank).toFixed(1)}`)
    .join(' ');
}

/** What to do about one term, in a word, with the reason behind it. */
export type Advice = {
  verdict: 'keep' | 'push' | 'long_shot' | 'low_value' | 'watch';
  why: string;
};
export const ADVICE: Record<
  Advice['verdict'],
  { label: string; dot: string; order: number; meaning: string }
> = {
  push: {
    label: 'Push',
    dot: 'bg-accent',
    order: 0,
    meaning: 'within reach of the first screen; adding it to your listing can lift it',
  },
  keep: {
    label: 'Keep',
    dot: 'bg-success',
    order: 1,
    meaning: 'already on the first screen; leave it in your listing',
  },
  watch: {
    label: 'Watch',
    dot: 'bg-fg/40',
    order: 2,
    meaning: 'far back for now; give it a few weeks before changing anything',
  },
  low_value: {
    label: 'Low value',
    dot: 'bg-fg/20',
    order: 3,
    meaning: 'few people search it; spend your words elsewhere',
  },
  long_shot: {
    label: 'Long shot',
    dot: 'bg-fg/20',
    order: 4,
    meaning: 'big apps hold the top 10; a narrower phrase is easier to win',
  },
};

/** The verdicts present in these rows, in ADVICE order, for the legend. */
export function verdictsIn(
  rows: KeywordRank[],
  me: string | null,
  popularity: Map<string, TermPopularity> | null,
): Advice['verdict'][] {
  const seen = new Set(
    rows.map((r) => {
      const p = popularity ? (popularity.get(r.keyword)?.popularity ?? 0) : null;
      return adviceFor(r, competitionOf(r, me), p).verdict;
    }),
  );
  return (Object.keys(ADVICE) as Advice['verdict'][])
    .filter((v) => seen.has(v))
    .sort((a, b) => ADVICE[a].order - ADVICE[b].order);
}

/**
 * Popularity says whether a term is worth it, competition whether it is
 * winnable, rank how far there is to go. Only the name, subtitle and keyword
 * field count for search, so "push" means put it in one of those.
 */
export function adviceFor(
  row: KeywordRank,
  competition: Competition | null,
  popularity: number | null,
): Advice {
  const rank = row.rank;
  if (rank !== null && rank <= 3)
    return { verdict: 'keep', why: 'You’re in the top 3. Keep the word in your listing.' };
  if (popularity !== null && popularity <= 1 && (rank === null || rank > 10))
    return {
      verdict: 'low_value',
      why: 'Few people search this. Spend your listing’s words on busier terms.',
    };
  if (rank !== null && rank <= 10)
    return {
      verdict: 'keep',
      why: 'You’re on the first screen. Keep it, and lift it with ratings and downloads.',
    };
  if (competition === 'high' && (rank === null || rank > 30))
    return {
      verdict: 'long_shot',
      why: 'Apps with many ratings hold the top 10. A narrower phrase is easier to win.',
    };
  if (rank !== null && rank <= 30)
    return {
      verdict: 'push',
      why: 'Close to the first screen. Put it in your name or subtitle to climb.',
    };
  if (competition === 'low')
    return {
      verdict: 'push',
      why: 'The top 10 here are small apps. Add it to your subtitle or keyword field.',
    };
  return {
    verdict: 'watch',
    why: 'Far back for now. Track it a few weeks before changing your listing for it.',
  };
}

/** One sentence above the table: how many are on the first screen, and which to push. */
export function summarize(
  rows: KeywordRank[],
  me: string | null,
  popularity: Map<string, TermPopularity> | null,
): string | null {
  if (rows.length === 0) return null;
  const top = rows.filter((r) => zoneOf(r.rank) === 'top').length;
  const push = rows
    .filter(
      (r) =>
        adviceFor(
          r,
          competitionOf(r, me),
          popularity ? (popularity.get(r.keyword)?.popularity ?? 0) : null,
        ).verdict === 'push',
    )
    .map((r) => `“${r.keyword}”`);
  const first = `${top} of ${rows.length} on the first screen.`;
  if (push.length === 0) return `${first} Nothing to push right now.`;
  const list =
    push.length === 1 ? push[0] : `${push.slice(0, -1).join(', ')} and ${push.at(-1) ?? ''}`;
  return `${first} Worth pushing: ${list}.`;
}
