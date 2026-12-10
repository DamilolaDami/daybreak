import { describe, expect, it } from 'vitest';
import { categoryName, deviceLabel, imageUrl, readListing, updateListingField } from './listing';
import type { AscHttp } from './subscriptions';

const tpl = (w: number, h: number) => ({
  templateUrl: 'https://is1-ssl.mzstatic.com/image/thumb/x/{w}x{h}bb.{f}',
  width: w,
  height: h,
});

describe('App Store listing', () => {
  it('formats categories and Apple image templates', () => {
    expect(categoryName('HEALTH_AND_FITNESS')).toBe('Health & Fitness');
    expect(categoryName('FOOD_AND_DRINK')).toBe('Food & Drink');
    expect(imageUrl(tpl(1290, 2796), 360)).toEqual({
      url: 'https://is1-ssl.mzstatic.com/image/thumb/x/360x780bb.png',
      width: 360,
      height: 780,
    });
    expect(imageUrl(null, 100)).toBeNull();
    expect(
      [
        'APP_IPHONE_67',
        'APP_IPHONE_69',
        'APP_IPAD_PRO_3GEN_129',
        'APP_IPAD_PRO_3GEN_11',
        'APP_DESKTOP',
        'APP_WATCH_ULTRA',
      ].map(deviceLabel),
    ).toEqual(['iPhone 6.7″', 'iPhone 6.9″', 'iPad 12.9″', 'iPad 11″', 'Mac', 'Apple Watch Ultra']);
    expect(deviceLabel('APP_IPHONE_DUO')).toBe('iPhone Duo');
  });

  it('reads info, the live and next versions, screenshots and the icon', async () => {
    const urls: string[] = [];
    const http: AscHttp = {
      getOrNull: async () => null,
      post: async () => null,
      patch: async () => null,
      async get(u) {
        urls.push(u);
        const p = new URL(u).pathname;
        if (p.endsWith('/appInfos'))
          return {
            data: [
              {
                type: 'appInfos',
                id: 'i1',
                relationships: {
                  appInfoLocalizations: { data: [{ type: 'appInfoLocalizations', id: 'l1' }] },
                  primaryCategory: { data: { type: 'appCategories', id: 'FOOD_AND_DRINK' } },
                },
              },
            ],
            included: [
              {
                type: 'appInfoLocalizations',
                id: 'l1',
                attributes: {
                  locale: 'en-US',
                  name: 'EatWise',
                  subtitle: 'Scan meals, eat better',
                },
              },
            ],
          };
        if (p.endsWith('/appStoreVersions'))
          return {
            data: [
              {
                type: 'appStoreVersions',
                id: 'v2',
                attributes: { versionString: '1.4', appStoreState: 'PREPARE_FOR_SUBMISSION' },
              },
              {
                type: 'appStoreVersions',
                id: 'v1',
                attributes: { versionString: '1.3', appStoreState: 'READY_FOR_SALE' },
              },
              {
                type: 'appStoreVersions',
                id: 'v0',
                attributes: { versionString: '1.2', appStoreState: 'REPLACED_WITH_NEW_VERSION' },
              },
            ],
          };
        if (p.includes('/appStoreVersions/v1/'))
          return {
            data: [
              {
                type: 'appStoreVersionLocalizations',
                id: 'vl1',
                attributes: {
                  locale: 'en-US',
                  description: 'Live text',
                  keywords: 'meal,scan',
                  whatsNew: 'Fixes',
                },
              },
            ],
          };
        if (p.includes('/appStoreVersions/v2/'))
          return {
            data: [
              {
                type: 'appStoreVersionLocalizations',
                id: 'vl2',
                attributes: { locale: 'en-US', description: 'Next text' },
              },
            ],
          };
        if (p.includes('/appStoreVersionLocalizations/vl2/appScreenshotSets'))
          return {
            data: [
              {
                type: 'appScreenshotSets',
                id: 's3',
                attributes: { screenshotDisplayType: 'APP_IPHONE_69' },
                relationships: {
                  appScreenshots: {
                    data: [
                      { type: 'appScreenshots', id: 'a3' },
                      { type: 'appScreenshots', id: 'a4' },
                    ],
                  },
                },
              },
            ],
            included: [
              { type: 'appScreenshots', id: 'a3', attributes: { imageAsset: tpl(1320, 2868) } },
              // Still processing: Apple has no image for it yet.
              { type: 'appScreenshots', id: 'a4', attributes: { imageAsset: null } },
            ],
          };
        if (p.includes('/appStoreVersionLocalizations/vl1/appScreenshotSets'))
          return {
            data: [
              {
                type: 'appScreenshotSets',
                id: 's2',
                attributes: { screenshotDisplayType: 'APP_IPAD_PRO_129' },
                relationships: { appScreenshots: { data: [{ type: 'appScreenshots', id: 'a2' }] } },
              },
              {
                type: 'appScreenshotSets',
                id: 's1',
                attributes: { screenshotDisplayType: 'APP_IPHONE_67' },
                relationships: { appScreenshots: { data: [{ type: 'appScreenshots', id: 'a1' }] } },
              },
            ],
            included: [
              { type: 'appScreenshots', id: 'a1', attributes: { imageAsset: tpl(1290, 2796) } },
              { type: 'appScreenshots', id: 'a2', attributes: { imageAsset: tpl(2048, 2732) } },
            ],
          };
        if (p === '/v1/builds')
          return {
            data: [{ type: 'builds', id: 'b1', attributes: { iconAssetToken: tpl(1024, 1024) } }],
          };
        throw new Error(`unexpected ${p}`);
      },
    };
    const l = await readListing(http, '123');
    expect(l).toMatchObject({
      name: 'EatWise',
      subtitle: 'Scan meals, eat better',
      primaryCategory: 'Food & Drink',
      secondaryCategory: null,
    });
    expect(l.live).toMatchObject({
      versionString: '1.3',
      state: 'READY_FOR_SALE',
      description: 'Live text',
      keywords: 'meal,scan',
    });
    expect(l.next).toMatchObject({
      versionString: '1.4',
      state: 'PREPARE_FOR_SUBMISSION',
      description: 'Next text',
    });
    expect(l.screenshots.map((s) => s.displayType)).toEqual(['APP_IPHONE_67', 'APP_IPAD_PRO_129']);
    // New uploads go on the version being prepared, so it is read too.
    expect(l.nextScreenshots?.map((s) => [s.displayType, s.urls.length])).toEqual([
      ['APP_IPHONE_69', 1],
    ]);
    expect(l.iconUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/x/256x256bb.png');
    expect(urls.some((u) => u.includes('sort=-uploadedDate'))).toBe(true);
  });
});

describe('updateListingField', () => {
  const make = (current: string | null) => {
    const patches: unknown[] = [];
    const http: AscHttp = {
      get: async () => ({
        data: {
          type: 'appStoreVersionLocalizations',
          id: 'vl1',
          attributes: { description: current },
        },
      }),
      getOrNull: async () => null,
      post: async () => null,
      patch: async (path, doc) => {
        patches.push({ path, doc });
        return { data: null };
      },
    };
    return { http, patches };
  };
  const input = {
    target: 'version' as const,
    localizationId: 'vl1',
    field: 'description' as const,
    before: 'Old',
    after: 'New',
  };

  it('patches only the one field when the current value is what the plan saw', async () => {
    const { http, patches } = make('Old');
    expect(await updateListingField(http, input)).toEqual({ changed: true });
    expect(patches).toEqual([
      {
        path: '/v1/appStoreVersionLocalizations/vl1',
        doc: {
          data: {
            type: 'appStoreVersionLocalizations',
            id: 'vl1',
            attributes: { description: 'New' },
          },
        },
      },
    ]);
  });

  it('is a no-op when already applied, and refuses when edited elsewhere', async () => {
    const same = make('New');
    expect(await updateListingField(same.http, input)).toEqual({ changed: false });
    expect(same.patches).toEqual([]);
    const stale = make('Someone else');
    await expect(updateListingField(stale.http, input)).rejects.toThrow(
      /changed in App Store Connect/,
    );
    expect(stale.patches).toEqual([]);
  });
});

describe('replyToAscReview', () => {
  const make = (existing: unknown) => {
    const posts: unknown[] = [];
    const http: AscHttp = {
      get: async () => null,
      getOrNull: async () => existing,
      post: async (path, doc) => (
        posts.push({ path, doc }),
        { data: { type: 'customerReviewResponses', id: 'r1' } }
      ),
      patch: async () => null,
    };
    return { http, posts };
  };
  it('posts a reply once and never overwrites a different one', async () => {
    const { replyToAscReview } = await import('./listing');
    const fresh = make(null);
    expect(await replyToAscReview(fresh.http, { storeReviewId: 'rev1', body: 'Thanks!' })).toEqual({
      changed: true,
    });
    expect(fresh.posts).toEqual([
      {
        path: '/v1/customerReviewResponses',
        doc: {
          data: {
            type: 'customerReviewResponses',
            attributes: { responseBody: 'Thanks!' },
            relationships: { review: { data: { type: 'customerReviews', id: 'rev1' } } },
          },
        },
      },
    ]);
    const same = make({
      data: { type: 'customerReviewResponses', id: 'r1', attributes: { responseBody: 'Thanks!' } },
    });
    expect(await replyToAscReview(same.http, { storeReviewId: 'rev1', body: 'Thanks!' })).toEqual({
      changed: false,
    });
    const other = make({
      data: {
        type: 'customerReviewResponses',
        id: 'r1',
        attributes: { responseBody: 'Older reply' },
      },
    });
    await expect(
      replyToAscReview(other.http, { storeReviewId: 'rev1', body: 'Thanks!' }),
    ).rejects.toThrow(/already has a reply/);
    expect(other.posts).toEqual([]);
  });
});
