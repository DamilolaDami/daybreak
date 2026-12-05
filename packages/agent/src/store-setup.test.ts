import { describe, expect, it } from 'vitest';
import type { Catalog, SubscriptionSetup } from '@daybreak/contracts';
import { SubscriptionSetupSchema } from '@daybreak/contracts';
import { ASC_STEP, buildSubscriptionPlan, planSummary } from './store-setup';
import { PLAY_STEP } from './play-subscription-plan';

const APP = '00000000-0000-4000-8000-000000000001';
const setup: SubscriptionSetup = SubscriptionSetupSchema.parse({
  group: { referenceName: 'Pro', displayName: 'EatWise Pro' },
  subscriptions: [
    {
      productId: 'com.x.pro.monthly',
      name: 'Pro Monthly',
      displayName: 'Pro',
      description: 'Every feature',
      period: 'ONE_MONTH',
      usdPrice: '4.99',
      freeTrial: 'ONE_WEEK',
    },
    {
      productId: 'com.x.pro.yearly',
      name: 'Pro Yearly',
      displayName: 'Pro Yearly',
      description: 'Save 40%',
      period: 'ONE_YEAR',
      usdPrice: '34.99',
      level: 1,
    },
  ],
});

describe('buildSubscriptionPlan', () => {
  it('creates everything for a new app, in a safe order, with nothing destructive', () => {
    const plan = buildSubscriptionPlan({ appId: APP, appName: 'EatWise', setup, catalog: [] });
    expect(plan.title).toBe('Set up 2 subscriptions for EatWise');
    expect(plan.steps.map((s) => s.kind)).toEqual([
      ASC_STEP.group,
      ASC_STEP.subscription,
      ASC_STEP.availability,
      ASC_STEP.price,
      ASC_STEP.trial,
      ASC_STEP.subscription,
      ASC_STEP.availability,
      ASC_STEP.price,
    ]);
    expect(
      plan.steps.every((s) => s.change === 'create' && !s.destructive && s.status === 'pending'),
    ).toBe(true);
    expect(plan.steps[3]?.title).toBe('Set the price to $4.99 / month');
    expect(plan.steps[4]?.title).toBe('Add a 1-week free trial');
    expect(planSummary(plan)).toBe('8 changes to App Store Connect');
  });

  it('skips what already exists and never overwrites a live price', () => {
    const catalog: Catalog = [
      {
        id: 'g1',
        referenceName: 'Pro',
        displayName: 'EatWise Pro',
        subscriptions: [
          {
            id: 's1',
            name: 'Pro Monthly',
            productId: 'com.x.pro.monthly',
            period: 'ONE_MONTH',
            state: 'APPROVED',
            level: 1,
            usdPrice: '3.99',
            introOffer: null,
          },
        ],
      },
    ];
    const plan = buildSubscriptionPlan({ appId: APP, appName: 'EatWise', setup, catalog });
    const monthly = plan.steps.filter((s) => s.group.includes('com.x.pro.monthly'));
    expect(monthly.map((s) => [s.kind, s.change])).toEqual([
      [ASC_STEP.subscription, 'unchanged'],
      [ASC_STEP.availability, 'unchanged'],
      [ASC_STEP.price, 'unchanged'],
      [ASC_STEP.trial, 'create'],
    ]);
    expect(monthly[2]?.title).toBe('Price stays $3.99 / month');
    expect(monthly[2]?.detail).toContain('You proposed $4.99');
    expect(plan.steps[0]?.change).toBe('unchanged');
    expect(
      plan.steps.filter((s) => s.change === 'unchanged').every((s) => s.status === 'skipped'),
    ).toBe(true);
    expect(planSummary(plan)).toBe('4 changes to App Store Connect, 4 already in place');
  });

  it('validates the proposal before any plan is built', () => {
    const bad = SubscriptionSetupSchema.safeParse({
      group: { referenceName: 'Pro', displayName: 'Pro' },
      subscriptions: [
        {
          productId: 'has spaces',
          name: 'x',
          displayName: 'x'.repeat(40),
          description: 'd',
          period: 'ONE_MONTH',
          usdPrice: '9.9',
        },
      ],
    });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues.map((i) => i.path.join('.'))).toEqual(
      expect.arrayContaining([
        'subscriptions.0.productId',
        'subscriptions.0.displayName',
        'subscriptions.0.usdPrice',
      ]),
    );
  });
});

describe('buildSubscriptionPlan for Google Play', () => {
  const both = SubscriptionSetupSchema.parse({
    ...setup,
    stores: ['app_store', 'google_play'],
    subscriptions: setup.subscriptions.map((s, i) =>
      i === 0 ? { ...s, priceOverrides: { googlePlay: [{ region: 'IN', price: '199' }] } } : s,
    ),
  });

  it('adds Play steps after the App Store ones, grouped per store', () => {
    const plan = buildSubscriptionPlan({
      appId: APP,
      appName: 'EatWise',
      setup: both,
      catalog: [],
      playCatalog: [],
    });
    const play = plan.steps.filter((s) => s.kind.startsWith('play.'));
    expect(play.map((s) => s.kind)).toEqual([
      PLAY_STEP.subscription,
      PLAY_STEP.activate,
      PLAY_STEP.trial,
      PLAY_STEP.subscription,
      PLAY_STEP.activate,
    ]);
    expect(play[0]?.group).toBe('Google Play · Pro · com.x.pro.monthly');
    expect(play[0]?.input).toMatchObject({
      basePlanId: 'monthly',
      billingPeriod: 'P1M',
      overrides: [{ region: 'IN', price: '199' }],
    });
    expect(play[0]?.detail).toContain('Hand-picked: IN 199');
    expect(play[3]?.input).toMatchObject({ basePlanId: 'yearly', billingPeriod: 'P1Y' });
    expect(plan.steps[0]?.group).toBe('App Store · Group · EatWise Pro');
    expect(planSummary(plan)).toBe('13 changes to App Store Connect and Google Play');
  });

  it('skips what Play already has and refuses ids Play can’t use', () => {
    const playOnly = SubscriptionSetupSchema.parse({ ...setup, stores: ['google_play'] });
    const plan = buildSubscriptionPlan({
      appId: APP,
      appName: 'EatWise',
      setup: playOnly,
      catalog: [],
      playCatalog: [
        {
          productId: 'com.x.pro.monthly',
          title: 'Pro',
          basePlans: [
            {
              basePlanId: 'monthly',
              state: 'ACTIVE',
              billingPeriod: 'P1M',
              usdPrice: '4.99',
              offerIds: ['free-trial'],
            },
          ],
        },
      ],
    });
    expect(plan.goal).toBe('Set up subscriptions in Google Play');
    expect(plan.steps.filter((s) => s.group.includes('monthly')).map((s) => s.change)).toEqual([
      'unchanged',
      'unchanged',
      'unchanged',
    ]);

    const upper = SubscriptionSetupSchema.parse({
      ...playOnly,
      subscriptions: [{ ...setup.subscriptions[0], productId: 'com.X.Pro' }],
    });
    expect(() =>
      buildSubscriptionPlan({ appId: APP, appName: 'EatWise', setup: upper, catalog: [] }),
    ).toThrow(/lowercase/);
  });
});
