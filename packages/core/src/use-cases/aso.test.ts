import { describe, expect, it } from 'vitest';
import { funnelSummary, keywordSummary } from './aso';

describe('ASO summaries', () => {
  it('adds up the funnel by day and source, and keeps missing days as no report', () => {
    const f = funnelSummary({
      rows: [
        { date: '2026-11-01', source: 'App Store search', impressions: 50, pageViews: 5, gets: 1 },
        {
          date: '2026-11-03',
          source: 'App Store search',
          impressions: 100,
          pageViews: 10,
          gets: 3,
        },
        { date: '2026-11-03', source: 'App Store browse', impressions: 400, pageViews: 4, gets: 1 },
      ],
      dates: ['2026-11-02', '2026-11-03'],
      previousDates: ['2026-10-31', '2026-11-01'],
      setup: 'ready',
      lastSyncedAt: 1,
      lastError: null,
    });
    expect(f.days).toEqual([
      { date: '2026-11-02', counts: null },
      { date: '2026-11-03', counts: { impressions: 500, pageViews: 14, gets: 4 } },
    ]);
    expect(f.previous).toEqual({ impressions: 50, pageViews: 5, gets: 1 });
    expect(f.sources.map((s) => s.source)).toEqual(['App Store browse', 'App Store search']);
    expect(f.daysAvailable).toBe(1);
  });

  it('reports each keyword’s rank, 7-day change and who keeps showing up', () => {
    const top = (ids: string[]) =>
      ids.map((id) => ({ id, name: `App ${id}`, rating: 4.5, ratings: 100 }));
    const k = keywordSummary({
      rows: [
        {
          keyword: 'meal planner',
          country: 'us',
          date: '2026-11-20',
          rank: 12,
          raw: top(['a', 'b']),
        },
        {
          keyword: 'meal planner',
          country: 'us',
          date: '2026-11-27',
          rank: 5,
          raw: top(['a', 'me']),
        },
        { keyword: 'recipes', country: 'us', date: '2026-11-27', rank: null, raw: top(['a', 'c']) },
        { keyword: 'recipes', country: 'gb', date: '2026-11-27', rank: 1, raw: [] },
      ],
      keywords: ['meal planner', 'recipes', 'new term'],
      country: 'us',
      ascAppId: 'me',
      checking: false,
      lastError: null,
    });
    expect(k.keywords.map((x) => [x.keyword, x.rank, x.change])).toEqual([
      ['meal planner', 5, 7],
      ['recipes', null, null],
      ['new term', null, null],
    ]);
    expect(k.keywords[2]?.checkedOn).toBeNull();
    expect(k.competitors.map((c) => [c.id, c.appearances])).toEqual([
      ['a', 2],
      ['c', 1],
    ]);
  });
});
