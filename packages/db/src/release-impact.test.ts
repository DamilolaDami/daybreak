import { expect, it } from 'vitest';
import { openDatabase } from './open';
import { createAppRepo } from './repos/apps';
import { createReviewRepo } from './repos/reviews';
import { createReleaseImpactRepo } from './repos/release-impact';

it('aggregates all synced reviews by app, store and half-open UTC period while limiting examples', async () => {
  const opened = await openDatabase(':memory:');
  try {
    const apps = createAppRepo(opened.db);
    const app = apps.create({
      name: 'Example',
      bundleId: null,
      packageName: null,
      ascAppId: null,
      ascCredentialId: null,
      playCredentialId: null,
      repoPath: null,
    });
    const other = apps.create({
      name: 'Other',
      bundleId: null,
      packageName: null,
      ascAppId: null,
      ascCredentialId: null,
      playCredentialId: null,
      repoPath: null,
    });
    const reviews = createReviewRepo(opened.db);
    const impact = createReleaseImpactRepo(opened.db);
    const start = Date.parse('2026-11-08T00:00:00Z');
    for (let i = 0; i < 8; i++)
      reviews.upsert(app.id, 'app_store', {
        storeReviewId: `r${i}`,
        rating: i === 7 ? 5 : 1,
        title: null,
        body: `review ${i}`,
        locale: null,
        territory: null,
        appVersion: '1.0',
        author: null,
        createdAt: start + i,
        updatedAt: start + i,
        replied: false,
        raw: {},
      });
    const sample = {
      storeReviewId: 'outside',
      rating: 1,
      title: null,
      body: 'outside',
      locale: null,
      territory: null,
      appVersion: null,
      author: null,
      createdAt: start - 1,
      updatedAt: start,
      replied: false,
      raw: {},
    };
    reviews.upsert(app.id, 'app_store', sample);
    reviews.upsert(other.id, 'app_store', { ...sample, storeReviewId: 'other', createdAt: start });
    reviews.upsert(app.id, 'google_play', { ...sample, storeReviewId: 'play', createdAt: start });
    const result = impact.reviewWindow(app.id, 'app_store', start, start + 8);
    expect(result).toMatchObject({ count: 8, lowRated: 7, ratingTotal: 12 });
    expect(result.samples).toHaveLength(5);
    expect(
      result.samples.every(
        (review) => review.appId === app.id && review.store === 'app_store' && review.rating === 1,
      ),
    ).toBe(true);
    expect(impact.reviewWindow(app.id, 'app_store', start, start + 7).count).toBe(7);
    reviews.upsert(app.id, 'app_store', {
      ...sample,
      storeReviewId: 'newer',
      appVersion: '1.1',
      createdAt: start + 3 * 86_400_000,
    });
    // Versions by first synced review, newest first; null versions and other stores are left out.
    expect(impact.versionsSeen(app.id, 'app_store')).toEqual([
      { version: '1.1', firstSeen: '2026-11-11', source: 'reviews', count: 1 },
      { version: '1.0', firstSeen: '2026-11-08', source: 'reviews', count: 8 },
    ]);
  } finally {
    opened.close();
  }
});
