import { describe, expect, it } from 'vitest';
import { diffCompetitor, snapshotOf, textHash, type CompetitorListing } from './competitor-watch';

const listing = (over: Partial<CompetitorListing> = {}): CompetitorListing => ({
  id: '42',
  name: 'Budgetly',
  version: '4.1',
  rating: 4.6,
  ratings: 1200,
  price: 'Free',
  description: 'Track spending.',
  releaseNotes: null,
  screenshots: 6,
  ...over,
});

describe('diffCompetitor', () => {
  it('records the first look without calling it news', () => {
    expect(diffCompetitor({ appId: 'a', before: null, now: listing(), at: 1 })).toEqual([]);
  });

  it('reports a new version, price, rating and listing change', () => {
    const before = snapshotOf(listing(), 1);
    const changes = diffCompetitor({
      appId: 'a',
      before,
      now: listing({
        version: '4.2',
        releaseNotes: 'Shared budgets   with family.',
        price: '$2.99',
        rating: 4.4,
        description: 'Track spending together.',
        screenshots: 8,
      }),
      at: 2,
    });
    expect(changes.map((c) => [c.kind, c.title])).toEqual([
      ['version', 'Budgetly shipped 4.2'],
      ['price', 'Budgetly changed its price'],
      ['rating', 'Budgetly’s rating fell to 4.4'],
      ['listing', 'Budgetly updated its listing'],
    ]);
    expect(changes[0]?.detail).toBe('Shared budgets with family.');
    expect(changes[3]?.detail).toBe('New description · 6 → 8 screenshots');
  });

  it('ignores small rating noise and an unchanged listing', () => {
    const before = snapshotOf(listing(), 1);
    expect(diffCompetitor({ appId: 'a', before, now: listing({ rating: 4.65 }), at: 2 })).toEqual(
      [],
    );
  });

  it('hashes text stably', () => {
    expect(textHash('abc')).toBe(textHash('abc'));
    expect(textHash('abc')).not.toBe(textHash('abd'));
  });
});
