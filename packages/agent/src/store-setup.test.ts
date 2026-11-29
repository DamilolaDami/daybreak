import { describe, expect, it } from 'vitest';
import type { Catalog, SubscriptionSetup } from '@daybreak/contracts';
import { SubscriptionSetupSchema } from '@daybreak/contracts';
import { ASC_STEP, buildSubscriptionPlan, planSummary } from './store-setup';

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
