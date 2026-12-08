import type { AppliedChange } from '@daybreak/contracts';
import { describe, expect, it } from 'vitest';
import type { FunnelRowIn, RankRowIn } from './aso';
import { changeImpact } from './aso-impact';

const day = (n: number) => {
  const d = new Date(Date.UTC(2026, 10, 1));
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const change = (over: Partial<AppliedChange> = {}): AppliedChange => ({
  planId: 'p1',
  kind: 'listing',
  title: 'Update the keyword field',
  at: Date.parse(`${day(14)}T10:00:00Z`),
  date: day(14),
  steps: 1,
  undoable: true,
  revertOf: null,
  ...over,
});

/** Days 0–13 before, day 14 is the change, then 15… after. */
function funnel(before: [number, number, number], after: [number, number, number], afterDays = 14) {
  const rows: FunnelRowIn[] = [];
  for (let i = 0; i < 14; i++) {
    const [impressions, pageViews, gets] = before;
    rows.push({ date: day(i), source: 'App Store search', impressions, pageViews, gets });
  }
  for (let i = 15; i < 15 + afterDays; i++) {
    const [impressions, pageViews, gets] = after;
    rows.push({ date: day(i), source: 'App Store search', impressions, pageViews, gets });
  }
  return rows;
}

const base = { ranks: [], country: 'us', keywords: [], setup: 'ready' as const, today: day(40) };

describe('changeImpact', () => {
  it('compares per-day counts and rates around the change and calls a clear gain better', () => {
    const r = changeImpact({
      ...base,
      changes: [change()],
      funnel: funnel([1000, 100, 10], [1200, 150, 15]),
    });
    const c = r.changes[0];
    expect(c?.verdict).toBe('better');
    expect(c?.daysBefore).toBe(14);
    expect(c?.daysAfter).toBe(14);
    const by = Object.fromEntries((c?.metrics ?? []).map((m) => [m.key, m]));
    expect(by.impressions?.before).toBe(1000);
    expect(by.impressions?.change).toBeCloseTo(0.2);
    expect(by.pageViewRate?.after).toBeCloseTo(0.125);
    expect(by.conversion?.change).toBeCloseTo(0);
    expect(by.gets?.change).toBeCloseTo(0.5);
    expect(c?.note).toMatch(/version goes live/);
  });

  it('calls small moves flat and big drops worse', () => {
    const flat = changeImpact({
      ...base,
      changes: [change()],
      funnel: funnel([1000, 100, 10], [1000, 100, 10.5]),
    });
    expect(flat.changes[0]?.verdict).toBe('flat');
    const worse = changeImpact({
      ...base,
      changes: [change()],
      funnel: funnel([1000, 100, 10], [900, 80, 6]),
    });
    expect(worse.changes[0]?.verdict).toBe('worse');
  });

  it('waits for a week of reports before judging, and says when there are none', () => {
    const early = changeImpact({
      ...base,
      changes: [change()],
      funnel: funnel([1000, 100, 10], [1000, 100, 30], 4),
    });
    expect(early.changes[0]?.verdict).toBe('too_early');
    expect(early.changes[0]?.daysAfter).toBe(4);
    const none = changeImpact({ ...base, changes: [change()], funnel: [] });
    expect(none.changes[0]?.verdict).toBe('no_data');
    expect(none.changes[0]?.metrics.every((m) => m.change === null)).toBe(true);
  });

  it('keeps only listing and release kinds, skips undos, newest first, and flags overlaps', () => {
    const r = changeImpact({
      ...base,
      changes: [
        change(),
        change({
          planId: 'p2',
          kind: 'screenshots',
          date: day(18),
          at: Date.parse(`${day(18)}T09:00:00Z`),
        }),
        change({
          planId: 'p3',
          kind: 'price-change',
          date: day(20),
          at: Date.parse(`${day(20)}T09:00:00Z`),
        }),
        change({
          planId: 'p4',
          revertOf: 'p1',
          date: day(30),
          at: Date.parse(`${day(30)}T09:00:00Z`),
        }),
      ],
      funnel: funnel([1000, 100, 10], [1000, 100, 10]),
    });
    expect(r.changes.map((c) => c.planId)).toEqual(['p2', 'p1']);
    expect(r.changes.find((c) => c.planId === 'p1')?.overlaps).toBe(true);
    expect(r.changes.find((c) => c.planId === 'p2')?.overlaps).toBe(false);
  });

  it('compares tracked keyword ranks the week before with the latest check since', () => {
    const rank = (keyword: string, n: number, value: number | null): RankRowIn => ({
      keyword,
      country: 'us',
      date: day(n),
      rank: value,
      raw: null,
    });
    const r = changeImpact({
      ...base,
      keywords: ['meal planner', 'recipes', 'grocery list', 'untracked'],
      ranks: [
        rank('meal planner', 12, 30),
        rank('meal planner', 20, 12),
        rank('recipes', 13, 8),
        rank('recipes', 22, 9),
        rank('grocery list', 10, 40),
        rank('grocery list', 25, null),
        rank('meal planner', 20, 1),
      ].map((x, i) => (i === 6 ? { ...x, country: 'gb' } : x)),
      changes: [change()],
      funnel: [],
    });
    expect(r.changes[0]?.ranks).toEqual({
      improved: 1,
      worse: 1,
      same: 1,
      movers: [
        { keyword: 'grocery list', before: 40, after: null },
        { keyword: 'meal planner', before: 30, after: 12 },
      ],
    });
  });

  it('has no rank reading when nothing is tracked', () => {
    const r = changeImpact({ ...base, changes: [change()], funnel: [] });
    expect(r.changes[0]?.ranks).toBeNull();
  });
});
