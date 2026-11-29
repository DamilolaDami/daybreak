import { describe, expect, it } from 'vitest';
import { lookupStoreApps, rankOf, searchStore } from './itunes';

const page = (results: unknown[]) =>
  (async () =>
    new Response(
      JSON.stringify({ resultCount: results.length, results }),
    )) as unknown as typeof fetch;

describe('App Store search', () => {
  it('returns results in order, skipping entries that are not apps', async () => {
    const r = await searchStore(
      'meal planner',
      'us',
      page([
        { trackId: 1, trackName: 'Mealime', averageUserRating: 4.8, userRatingCount: 50000 },
        { wrapperType: 'artist' },
        { trackId: 123, trackName: 'EatWise' },
      ]),
    );
    expect(r.map((a) => a.name)).toEqual(['Mealime', 'EatWise']);
    expect(rankOf(r, '123')).toBe(2);
    expect(rankOf(r, '999')).toBeNull();
  });

  it('builds the query from a storefront and term', async () => {
    let url = '';
    const f = (async (u: string) => {
      url = u;
      return new Response(JSON.stringify({ resultCount: 0, results: [] }));
    }) as unknown as typeof fetch;
    await searchStore('  calorie counter ', 'gb', f);
    expect(new URL(url).searchParams.get('term')).toBe('calorie counter');
    expect(new URL(url).searchParams.get('country')).toBe('gb');
    await expect(searchStore('x', 'usa', f)).rejects.toThrow();
  });

  it('says so plainly when Apple rate-limits', async () => {
    const f = (async () => new Response('', { status: 403 })) as unknown as typeof fetch;
    await expect(searchStore('x', 'us', f)).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('looks up listings and ignores ids that are not App Store ids', async () => {
    let url = '';
    const f = (async (u: string) => {
      url = u;
      return new Response(
        JSON.stringify({
          resultCount: 1,
          results: [
            {
              trackId: 1,
              trackName: 'Mealime',
              description: 'Plan meals',
              screenshotUrls: ['a', 'b'],
            },
          ],
        }),
      );
    }) as unknown as typeof fetch;
    const r = await lookupStoreApps(['1', 'drop table'], 'us', f);
    expect(new URL(url).searchParams.get('id')).toBe('1');
    expect(r[0]).toMatchObject({ name: 'Mealime', description: 'Plan meals', screenshots: 2 });
  });
});
