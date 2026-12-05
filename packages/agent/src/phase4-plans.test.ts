import { describe, expect, it } from 'vitest';
import { PriceChangeSchema, type Catalog, type PlayCatalog } from '@daybreak/contracts';
import { buildPlayListingPlan, PLAY_LISTING_STEP } from './play-listing-plan';
import { buildPriceChangePlan, PRICE_STEP } from './price-change-plan';

const APP = '00000000-0000-4000-8000-000000000001';
const listing = {
  language: 'en-US',
  title: 'Fernly',
  shortDescription: 'Plant care',
  fullDescription: 'Water on time.',
};

describe('Google Play listing plans', () => {
  it('makes one diffed step per field and skips unchanged ones', () => {
    const plan = buildPlayListingPlan({
      appId: APP,
      appName: 'Fernly',
      listings: [listing],
      changes: { language: 'en-US', title: 'Fernly', shortDescription: 'Plant care + light meter' },
    });
    expect(plan.kind).toBe('play-listing');
    expect(plan.steps.map((s) => [s.kind, s.change, s.destructive])).toEqual([
      [PLAY_LISTING_STEP, 'unchanged', false],
      [PLAY_LISTING_STEP, 'update', false],
    ]);
    expect(plan.steps[1]?.detail).toBe('“Plant care” → “Plant care + light meter”');
  });

  it('refuses a language the listing doesn’t have', () => {
    expect(() =>
      buildPlayListingPlan({
        appId: APP,
        appName: 'Fernly',
        listings: [listing],
        changes: { language: 'de-DE', title: 'Fernly' },
      }),
    ).toThrow(/no de-DE listing/);
  });
});

describe('price change plans', () => {
  const catalog: Catalog = [
    {
      id: 'g1',
      referenceName: 'Pro',
      displayName: 'Pro',
      subscriptions: [
        {
          id: 's1',
          name: 'Pro Monthly',
          productId: 'pro.monthly',
          period: 'ONE_MONTH',
          state: 'APPROVED',
          level: 1,
          usdPrice: '4.99',
          introOffer: null,
        },
      ],
    },
  ];
  const playCatalog: PlayCatalog = [
    {
      productId: 'pro.monthly',
      title: 'Pro',
      basePlans: [
        {
          basePlanId: 'monthly',
          state: 'ACTIVE',
          billingPeriod: 'P1M',
          usdPrice: '4.99',
          offerIds: [],
        },
      ],
    },
  ];
  const change = (over: object) =>
    PriceChangeSchema.parse({
      productId: 'pro.monthly',
      usdPrice: '5.99',
      stores: ['app_store', 'google_play'],
      ...over,
    });

  it('needs a second confirmation for every real change, in both stores', () => {
    const plan = buildPriceChangePlan({
      appId: APP,
      appName: 'Fernly',
      catalog,
      playCatalog,
      changes: [change({ startDate: '2026-12-20' })],
    });
    expect(plan.steps.map((s) => [s.kind, s.destructive, s.input])).toEqual([
      [
        PRICE_STEP.appStore,
        true,
        { productId: 'pro.monthly', usdPrice: '5.99', startDate: '2026-12-20' },
      ],
      [
        PRICE_STEP.googlePlay,
        true,
        { productId: 'pro.monthly', basePlanId: 'monthly', usdPrice: '5.99' },
      ],
    ]);
    expect(plan.steps[0]?.detail).toContain('People already subscribed keep their price');
  });

  it('skips prices that already match and asks which base plan when there are several', () => {
    const same = buildPriceChangePlan({
      appId: APP,
      appName: 'Fernly',
      catalog,
      playCatalog,
      changes: [change({ usdPrice: '4.99' })],
    });
    expect(same.steps.map((s) => [s.change, s.destructive])).toEqual([
      ['unchanged', false],
      ['unchanged', false],
    ]);
    const two: PlayCatalog = [
      {
        productId: 'pro.monthly',
        title: 'Pro',
        basePlans: [
          {
            basePlanId: 'monthly',
            state: 'ACTIVE',
            billingPeriod: 'P1M',
            usdPrice: '4.99',
            offerIds: [],
          },
          {
            basePlanId: 'yearly',
            state: 'ACTIVE',
            billingPeriod: 'P1Y',
            usdPrice: '39.99',
            offerIds: [],
          },
        ],
      },
    ];
    expect(() =>
      buildPriceChangePlan({
        appId: APP,
        appName: 'Fernly',
        catalog,
        playCatalog: two,
        changes: [change({ stores: ['google_play'] })],
      }),
    ).toThrow(/Pick a base plan for pro.monthly: monthly, yearly/);
  });
});
