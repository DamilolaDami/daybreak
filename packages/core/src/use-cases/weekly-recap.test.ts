import { describe, expect, it } from 'vitest';
import type { Review, SalesDay } from '@daybreak/contracts';
import { composeRecap, recapTime } from './weekly-recap';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 27, 16); // a Friday
const review = (appId: string, rating: number, daysAgo: number) =>
  ({ id: `${appId}${rating}${daysAgo}`, appId, rating, createdAt: NOW - daysAgo * DAY }) as Review;
const days = (prev: number, week: number): SalesDay[] =>
  Array.from({ length: 14 }, (_, i) => ({
    date: `2026-11-${String(13 + i).padStart(2, '0')}`,
    metrics: { firstTimeDownloads: i < 7 ? prev : week } as NonNullable<SalesDay['metrics']>,
  })) as SalesDay[];

describe('weekly recap', () => {
  it('adds up the week and compares downloads with the week before', () => {
    const r = composeRecap(
      {
        apps: [
          { id: 'a', name: 'EatWise' },
          { id: 'b', name: 'Stash' },
        ],
        reviews: [review('a', 5, 1), review('a', 3, 2), review('b', 4, 3), review('a', 1, 9)],
        replies: [{ appId: 'a', count: 2 }],
        applied: [
          { appId: 'a', title: 'Update the EatWise listing', status: 'succeeded', at: NOW - DAY },
          { appId: 'b', title: 'Old change', status: 'succeeded', at: NOW - 10 * DAY },
        ],
        sales: [
          { appId: 'a', days: days(10, 15) },
          { appId: 'b', days: days(5, 5) },
        ],
      },
      NOW,
    );
    expect(r.totals).toEqual({
      downloads: 140,
      previousDownloads: 105,
      reviews: 3,
      rating: 4,
      replies: 2,
      plansApplied: 1,
    });
    expect(r.headline).toBe('A good week: downloads are up');
    expect(r.highlights[0]).toBe('140 first-time downloads, 33% more than last week.');
    expect(r.highlights[1]).toBe('EatWise grew the most, with 35 more downloads.');
    expect(r.apps[0]?.shipped).toEqual(['Update the EatWise listing']);
  });

  it('says so when the week was quiet', () => {
    const r = composeRecap(
      { apps: [{ id: 'a', name: 'EatWise' }], reviews: [], replies: [], applied: [], sales: [] },
      NOW,
    );
    expect(r.headline).toBe('A quiet week');
    expect(r.totals.downloads).toBeNull();
    expect(r.highlights).toEqual(['Nothing new came in this week.']);
  });

  it('is due on the latest Friday afternoon', () => {
    const fri = new Date(2026, 10, 27, 16).getTime();
    expect(recapTime(new Date(2026, 10, 27, 18).getTime())).toBe(fri);
    expect(recapTime(new Date(2026, 10, 29, 9).getTime())).toBe(fri);
    expect(recapTime(new Date(2026, 11, 3, 9).getTime())).toBe(fri);
  });
});
