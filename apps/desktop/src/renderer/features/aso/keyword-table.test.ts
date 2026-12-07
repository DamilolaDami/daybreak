import { expect, it } from 'vitest';
import type { KeywordRank, TermPopularity } from '@daybreak/contracts';
import { adviceFor, arrange, competitionOf, summarize, trendPoints } from './keyword-table';

const ME = 'me';
const top = (ratings: number[], me?: number) =>
  ratings.map((n, i) => ({
    id: i === me ? ME : `a${i}`,
    name: i === me ? 'Me' : `App ${i}`,
    rating: 4.5,
    ratings: n,
  }));
const row = (
  keyword: string,
  rank: number | null,
  over: Partial<KeywordRank> = {},
): KeywordRank => ({
  keyword,
  rank,
  change: null,
  checkedOn: '2026-12-01',
  history: [],
  top: top([500, 600, 700]),
  ...over,
});
const pop = (entries: [string, number][]) =>
  new Map<string, TermPopularity>(
    entries.map(([term, p]) => [
      term,
      { term, popularity: p, score: null, rankInGenre: null, genre: null },
    ]),
  );

it('estimates competition from the median ratings of the other top apps, ignoring you', () => {
  expect(competitionOf(row('a', 2, { top: top([200, 900_000, 300, 400], 1) }), ME)).toBe('low');
  expect(competitionOf(row('a', 5, { top: top([2_000, 5_000, 30_000]) }), ME)).toBe('medium');
  expect(competitionOf(row('a', 5, { top: top([90_000, 50_000, 30_000, 1]) }), ME)).toBe('high');
  expect(competitionOf(row('a', 5, { top: top([90_000, 1]) }), ME)).toBeNull();
});

it('advises keep, push, long shot, low value or watch from rank, competition and popularity', () => {
  expect(adviceFor(row('a', 2), 'high', 1).verdict).toBe('keep');
  expect(adviceFor(row('a', 25), 'low', 1).verdict).toBe('low_value');
  expect(adviceFor(row('a', 8), 'high', 4).verdict).toBe('keep');
  expect(adviceFor(row('a', 60), 'high', 5).verdict).toBe('long_shot');
  expect(adviceFor(row('a', null), 'high', null).verdict).toBe('long_shot');
  expect(adviceFor(row('a', 18), 'high', 4).verdict).toBe('push');
  expect(adviceFor(row('a', 90), 'low', null).verdict).toBe('push');
  expect(adviceFor(row('a', 90), 'medium', 3).verdict).toBe('watch');
});

it('sorts by any column with empty values last either way, and filters by zone', () => {
  const rows = [
    row('b', 40),
    row('a', null),
    row('c', 4, { change: 3 }),
    row('d', 15, { change: -1 }),
  ];
  const by = (
    key: 'rank' | 'change' | 'keyword' | 'popularity',
    dir: 'asc' | 'desc',
    p = null as Map<string, TermPopularity> | null,
  ) =>
    arrange(rows, { sort: { key, dir }, filter: 'all', me: ME, popularity: p }).map(
      (r) => r.keyword,
    );
  expect(by('rank', 'asc')).toEqual(['c', 'd', 'b', 'a']);
  expect(by('rank', 'desc')).toEqual(['b', 'd', 'c', 'a']);
  expect(by('change', 'desc')).toEqual(['c', 'd', 'a', 'b']);
  expect(by('keyword', 'asc')).toEqual(['a', 'b', 'c', 'd']);
  expect(
    by(
      'popularity',
      'desc',
      pop([
        ['b', 5],
        ['d', 2],
      ]),
    ),
  ).toEqual(['b', 'd', 'a', 'c']);
  expect(
    arrange(rows, { sort: { key: 'rank', dir: 'asc' }, filter: 'close', me: ME, popularity: null }),
  ).toEqual([rows[3]]);
});

it('sums up the first screen and the terms worth pushing', () => {
  expect(summarize([row('a', 3), row('b', 15), row('c', 22)], ME, null)).toBe(
    '1 of 3 on the first screen. Worth pushing: “b” and “c”.',
  );
  expect(summarize([row('a', 3)], ME, null)).toBe(
    '1 of 1 on the first screen. Nothing to push right now.',
  );
  expect(summarize([], ME, null)).toBeNull();
});

it('draws better ranks higher and needs two days of history', () => {
  expect(trendPoints([{ date: '2026-12-01', rank: 5 }], 72, 22)).toBeNull();
  const pts = trendPoints(
    [
      { date: '2026-11-30', rank: 100 },
      { date: '2026-12-01', rank: 1 },
    ],
    72,
    22,
  );
  expect(pts?.split(' ').at(-1)).toBe('72.0,1.0');
});
