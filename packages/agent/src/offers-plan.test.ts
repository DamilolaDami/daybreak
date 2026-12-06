import { describe, expect, it } from 'vitest';
import {
  OFFER_STEP,
  OfferCodeDraftSchema,
  ProductPageTestDraftSchema,
  WinBackDraftSchema,
} from '@daybreak/contracts';
import {
  buildOffersPlan,
  OfferCodeStepSchema,
  PageTestStepSchema,
  WinBackStepSchema,
} from './offers-plan';

const base = {
  appId: '00000000-0000-4000-8000-0000000000a1',
  appName: 'Tally',
  today: '2026-12-06',
  existing: { offerCodes: {}, winBackIds: {}, tests: [] },
  offerCodes: [],
  winBacks: [],
  tests: [],
};
const code = OfferCodeDraftSchema.parse({
  productId: 'pro.monthly',
  name: 'Podcast 50',
  customers: ['NEW', 'EXPIRED'],
  offerMode: 'PAY_AS_YOU_GO',
  duration: 'ONE_MONTH',
  periods: 3,
  usdPrice: '1.99',
  codes: { count: 500, expires: '2027-01-31' },
});
const winBack = WinBackDraftSchema.parse({
  productId: 'pro.monthly',
  referenceName: 'Come back',
  offerId: 'come_back_1',
  offerMode: 'FREE_TRIAL',
  duration: 'ONE_MONTH',
  paidMonths: 2,
  lapsedMonths: { minimum: 1, maximum: 6 },
  startDate: '2026-12-10',
});
const test = ProductPageTestDraftSchema.parse({
  name: 'Icons',
  trafficPercent: 30,
  treatments: [{ name: 'Dark icon', appIconName: 'DarkIcon' }],
});

describe('offers plan', () => {
  it('lays out codes, one-time codes, a win-back and a test as steps the executors accept', () => {
    const plan = buildOffersPlan({
      ...base,
      offerCodes: [code],
      winBacks: [winBack],
      tests: [test],
    });
    expect(plan.kind).toBe('offers');
    expect(plan.title).toBe('Set up 2 offers and 1 product page test for Tally');
    expect(plan.steps.map((s) => s.kind)).toEqual([
      OFFER_STEP.code,
      OFFER_STEP.oneTimeCodes,
      OFFER_STEP.winBack,
      OFFER_STEP.pageTest,
    ]);
    expect(plan.steps[0]?.detail).toBe(
      '$1.99 per 1 month for 3 periods · for new, lapsed subscribers',
    );
    expect(OfferCodeStepSchema.parse(plan.steps[0]?.input)).toMatchObject({
      offerEligibility: 'STACK_WITH_INTRO_OFFERS',
      numberOfPeriods: 3,
    });
    expect(WinBackStepSchema.parse(plan.steps[2]?.input)).toMatchObject({
      periodCount: 1,
      priority: 'NORMAL',
      promoted: false,
    });
    expect(PageTestStepSchema.parse(plan.steps[3]?.input).trafficProportion).toBe(30);
  });

  it('leaves existing offers unchanged and adds treatments to an existing test', () => {
    const plan = buildOffersPlan({
      ...base,
      existing: {
        offerCodes: { 'pro.monthly': ['Podcast 50'] },
        winBackIds: { 'pro.monthly': ['come_back_1'] },
        tests: ['Icons'],
      },
      offerCodes: [{ ...code, codes: undefined }],
      winBacks: [winBack],
      tests: [test],
    });
    expect(plan.steps.map((s) => s.change)).toEqual(['unchanged', 'unchanged', 'update']);
  });

  it('refuses dates in the past and an empty plan', () => {
    expect(() =>
      buildOffersPlan({ ...base, winBacks: [{ ...winBack, startDate: '2026-12-01' }] }),
    ).toThrow(/past/);
    expect(() =>
      buildOffersPlan({
        ...base,
        offerCodes: [{ ...code, codes: { count: 1, expires: '2026-12-06' } }],
      }),
    ).toThrow(/expire/);
    expect(() => buildOffersPlan(base)).toThrow(/at least one/);
  });

  it('needs a price for paid offers and one period unless pay as you go', () => {
    expect(OfferCodeDraftSchema.safeParse({ ...code, usdPrice: undefined }).success).toBe(false);
    expect(
      OfferCodeDraftSchema.safeParse({ ...code, offerMode: 'PAY_UP_FRONT', periods: 2 }).success,
    ).toBe(false);
  });
});
