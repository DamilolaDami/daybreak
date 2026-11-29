import { describe, expect, it } from 'vitest';
import type { App } from '@daybreak/contracts';
import { appError } from '../errors';
import type { ReviewRepo, ReviewSource, StoreReview, UpsertResult } from '../ports';
import { makeSyncReviews, SYNC_OVERLAP_MS } from './sync-reviews';

const app: App = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Lunomeal',
  bundleId: 'com.example.luno',
  packageName: 'com.example.luno',
  ascAppId: '123',
  ascCredentialId: 'c1',
  playCredentialId: 'c2',
  repoPath: null,
  createdAt: 0,
};

const review = (id: string, at: number, replied = false): StoreReview => ({
  storeReviewId: id,
  rating: 5,
  title: null,
  body: 'Great',
  locale: 'en',
  territory: 'US',
  appVersion: '1.0',
  author: null,
  createdAt: at,
  updatedAt: at,
  replied,
  raw: {},
});

function source(store: ReviewSource['store'], rows: StoreReview[], fail = false) {
  const sinces: (number | undefined)[] = [];
  const s: ReviewSource & { sinces: typeof sinces } = {
    store,
    sinces,
    async *listReviews(_ref, opts) {
      sinces.push(opts.since);
      if (fail) throw appError('AUTH_EXPIRED', 'Apple rejected this key.');
      yield* rows;
    },
  };
  return s;
}

function repo(latest: Partial<Record<string, number>>): ReviewRepo {
  const seen = new Map<string, boolean>();
  return {
    latestTimestamp: (_a, store) => latest[store],
    upsert: (_a, store, r): UpsertResult => {
      const key = `${store}:${r.storeReviewId}`;
      if (!seen.has(key)) {
        seen.set(key, r.replied);
        return 'added';
      }
      if (seen.get(key) !== r.replied) {
        seen.set(key, r.replied);
        return 'updated';
      }
      return 'unchanged';
    },
    list: () => ({ items: [], nextCursor: null }),
  };
}

describe('syncReviews', () => {
  it('counts new and updated reviews, with an overlap window', async () => {
    const asc = source('app_store', [review('a', 1), review('a', 1, true), review('b', 2)]);
    const play = source('google_play', [review('a', 3)]);
    const sync = makeSyncReviews({
      sources: [asc, play],
      reviews: repo({ app_store: 10 * SYNC_OVERLAP_MS }),
    });

    expect(await sync(app)).toEqual({ added: 3, updated: 1, errors: [] });
    expect(asc.sinces).toEqual([9 * SYNC_OVERLAP_MS]);
    expect(play.sinces).toEqual([undefined]);
  });

  it('keeps syncing the other store when one fails', async () => {
    const asc = source('app_store', [], true);
    const play = source('google_play', [review('x', 1)]);
    const sync = makeSyncReviews({ sources: [asc, play], reviews: repo({}) });
    expect(await sync(app)).toEqual({
      added: 1,
      updated: 0,
      errors: [{ store: 'app_store', code: 'AUTH_EXPIRED', message: 'Apple rejected this key.' }],
    });
  });

  it('skips a store the app is not linked to', async () => {
    const play = source('google_play', [review('x', 1)]);
    const sync = makeSyncReviews({ sources: [play], reviews: repo({}) });
    expect(await sync({ ...app, packageName: null })).toEqual({ added: 0, updated: 0, errors: [] });
  });
});
