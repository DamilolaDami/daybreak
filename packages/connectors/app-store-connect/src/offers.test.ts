import { describe, expect, it, vi } from 'vitest';
import {
  ensureOfferCode,
  ensureOneTimeCodes,
  ensureProductPageTest,
  ensureWinBackOffer,
} from './offers';
import type { AscHttp } from './subscriptions';

vi.mock('./subscriptions', () => ({
  requireSubscription: async () => 'sub1',
  priceTargets: async () => ({
    subscriptionId: 'sub1',
    targets: [
      { territory: 'USA', pointId: 'pp-usa' },
      { territory: 'GBR', pointId: 'pp-gbr' },
      { territory: 'JPN', pointId: 'pp-jpn' },
    ],
  }),
}));

function fake(routes: Record<string, unknown> = {}) {
  const posts: { path: string; doc: unknown }[] = [];
  const http: AscHttp = {
    get: async (u) => routes[new URL(u).pathname] ?? { data: [] },
    getOrNull: async () => null,
    post: async (path, doc) => {
      posts.push({ path, doc });
      return { data: { type: 'x', id: `new-${posts.length}` } };
    },
    patch: async () => ({ data: null }),
  };
  return { http, posts };
}
const sold = {
  '/v1/subscriptions/sub1/prices': {
    data: ['USA', 'GBR'].map((t, i) => ({
      type: 'subscriptionPrices',
      id: `p${i}`,
      relationships: { territory: { data: { type: 'territories', id: t } } },
    })),
  },
};
const base = {
  productId: 'pro.monthly',
  name: 'Podcast listeners',
  customerEligibilities: ['NEW' as const, 'EXPIRED' as const],
  offerEligibility: 'STACK_WITH_INTRO_OFFERS' as const,
  duration: 'ONE_MONTH' as const,
  numberOfPeriods: 1,
};

describe('offer codes', () => {
  it('creates a free-trial offer code with every sold territory and no price points', async () => {
    const { http, posts } = fake(sold);
    await expect(
      ensureOfferCode(http, 'app', { ...base, offerMode: 'FREE_TRIAL' }),
    ).resolves.toEqual({
      offerCodeId: 'new-1',
      created: true,
    });
    expect(posts[0]).toEqual({
      path: '/v1/subscriptionOfferCodes',
      doc: {
        data: {
          type: 'subscriptionOfferCodes',
          attributes: {
            name: 'Podcast listeners',
            customerEligibilities: ['NEW', 'EXPIRED'],
            offerEligibility: 'STACK_WITH_INTRO_OFFERS',
            offerMode: 'FREE_TRIAL',
            duration: 'ONE_MONTH',
            numberOfPeriods: 1,
          },
          relationships: {
            subscription: { data: { type: 'subscriptions', id: 'sub1' } },
            prices: {
              data: [
                { type: 'subscriptionOfferCodePrices', id: '${price-0}' },
                { type: 'subscriptionOfferCodePrices', id: '${price-1}' },
              ],
            },
          },
        },
        included: [
          {
            type: 'subscriptionOfferCodePrices',
            id: '${price-0}',
            relationships: { territory: { data: { type: 'territories', id: 'USA' } } },
          },
          {
            type: 'subscriptionOfferCodePrices',
            id: '${price-1}',
            relationships: { territory: { data: { type: 'territories', id: 'GBR' } } },
          },
        ],
      },
    });
  });

  it('prices a discount only where the subscription is sold, and skips an existing name', async () => {
    const { http, posts } = fake(sold);
    await ensureOfferCode(http, 'app', {
      ...base,
      offerMode: 'PAY_AS_YOU_GO',
      numberOfPeriods: 3,
      usdPrice: '1.99',
    });
    const included = (posts[0]?.doc as { included: { relationships: object }[] }).included;
    expect(included.map((p) => p.relationships)).toEqual([
      {
        territory: { data: { type: 'territories', id: 'USA' } },
        subscriptionPricePoint: { data: { type: 'subscriptionPricePoints', id: 'pp-usa' } },
      },
      {
        territory: { data: { type: 'territories', id: 'GBR' } },
        subscriptionPricePoint: { data: { type: 'subscriptionPricePoints', id: 'pp-gbr' } },
      },
    ]);
    const again = fake({
      ...sold,
      '/v1/subscriptions/sub1/offerCodes': {
        data: [
          { type: 'subscriptionOfferCodes', id: 'oc1', attributes: { name: 'Podcast listeners' } },
        ],
      },
    });
    await expect(
      ensureOfferCode(again.http, 'app', { ...base, offerMode: 'FREE_TRIAL' }),
    ).resolves.toEqual({
      offerCodeId: 'oc1',
      created: false,
    });
    expect(again.posts).toEqual([]);
  });

  it('generates one-time codes once per batch', async () => {
    const routes = {
      '/v1/subscriptions/sub1/offerCodes': {
        data: [
          { type: 'subscriptionOfferCodes', id: 'oc1', attributes: { name: 'Podcast listeners' } },
        ],
      },
    };
    const { http, posts } = fake(routes);
    const batch = {
      productId: 'pro.monthly',
      offerName: 'Podcast listeners',
      numberOfCodes: 500,
      expirationDate: '2027-03-31',
    };
    await expect(ensureOneTimeCodes(http, 'app', batch)).resolves.toEqual({ created: true });
    expect(posts[0]?.doc).toMatchObject({
      data: {
        attributes: { numberOfCodes: 500, expirationDate: '2027-03-31', environment: 'PRODUCTION' },
        relationships: { offerCode: { data: { type: 'subscriptionOfferCodes', id: 'oc1' } } },
      },
    });
    const done = fake({
      ...routes,
      '/v1/subscriptionOfferCodes/oc1/oneTimeUseCodes': {
        data: [
          {
            type: 'subscriptionOfferCodeOneTimeUseCodes',
            id: 'b1',
            attributes: { numberOfCodes: 500, expirationDate: '2027-03-31' },
          },
        ],
      },
    });
    await expect(ensureOneTimeCodes(done.http, 'app', batch)).resolves.toEqual({ created: false });
  });
});

describe('win-back offers', () => {
  it('creates a win-back offer with its eligibility rules', async () => {
    const { http, posts } = fake(sold);
    await ensureWinBackOffer(http, 'app', {
      productId: 'pro.monthly',
      referenceName: 'Come back',
      offerId: 'winback_1',
      offerMode: 'PAY_UP_FRONT',
      duration: 'THREE_MONTHS',
      periodCount: 1,
      paidMonths: 2,
      lapsedMonths: { minimum: 1, maximum: 12 },
      startDate: '2026-12-15',
      priority: 'NORMAL',
      promoted: false,
      usdPrice: '4.99',
    });
    expect(posts[0]?.path).toBe('/v1/winBackOffers');
    expect(posts[0]?.doc).toMatchObject({
      data: {
        attributes: {
          customerEligibilityPaidSubscriptionDurationInMonths: 2,
          customerEligibilityTimeSinceLastSubscribedInMonths: { minimum: 1, maximum: 12 },
          promotionIntent: 'NOT_PROMOTED',
          startDate: '2026-12-15',
        },
      },
      included: [{ type: 'winBackOfferPrices' }, { type: 'winBackOfferPrices' }],
    });
  });
});

describe('product page tests', () => {
  it('creates the test and only the treatments it lacks', async () => {
    const { http, posts } = fake({
      '/v1/apps/123/appStoreVersionExperimentsV2': {
        data: [
          {
            type: 'appStoreVersionExperiments',
            id: 'exp1',
            attributes: { name: 'Icon test' },
            relationships: {
              appStoreVersionExperimentTreatments: {
                data: [{ type: 'appStoreVersionExperimentTreatments', id: 't1' }],
              },
            },
          },
        ],
        included: [
          {
            type: 'appStoreVersionExperimentTreatments',
            id: 't1',
            attributes: { name: 'Dark icon' },
          },
        ],
      },
    });
    await expect(
      ensureProductPageTest(http, '123', {
        name: 'Icon test',
        trafficProportion: 30,
        treatments: [
          { name: 'Dark icon', appIconName: 'AppIconDark' },
          { name: 'Gold icon', appIconName: 'AppIconGold' },
        ],
      }),
    ).resolves.toEqual({ testId: 'exp1', treatmentsAdded: 1 });
    expect(posts).toEqual([
      {
        path: '/v1/appStoreVersionExperimentTreatments',
        doc: {
          data: {
            type: 'appStoreVersionExperimentTreatments',
            attributes: { name: 'Gold icon', appIconName: 'AppIconGold' },
            relationships: {
              appStoreVersionExperimentV2: {
                data: { type: 'appStoreVersionExperiments', id: 'exp1' },
              },
            },
          },
        },
      },
    ]);
  });
});
