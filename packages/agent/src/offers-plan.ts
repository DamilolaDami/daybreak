import {
  OFFER_STEP,
  OfferDurationSchema,
  OfferModeSchema,
  type OfferCodeDraft,
  type Plan,
  type ProductPageTestDraft,
  type WinBackDraft,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { z } from 'zod';
import { PlanBuilder } from './plan-builder';

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Usd = z.string().regex(/^\d{1,4}(\.\d{2})?$/);

/** Step inputs, parsed again by the executors before anything is written. */
export const OfferCodeStepSchema = z.object({
  productId: z.string().min(1),
  name: z.string().min(1).max(64),
  customerEligibilities: z.array(z.enum(['NEW', 'EXISTING', 'EXPIRED'])).min(1),
  offerEligibility: z.enum(['STACK_WITH_INTRO_OFFERS', 'REPLACE_INTRO_OFFERS']),
  offerMode: OfferModeSchema,
  duration: OfferDurationSchema,
  numberOfPeriods: z.number().int().min(1).max(12),
  usdPrice: Usd.optional(),
});
export const OneTimeCodesStepSchema = z.object({
  productId: z.string().min(1),
  offerName: z.string().min(1).max(64),
  numberOfCodes: z.number().int().min(1).max(10_000),
  expirationDate: Day,
});
export const WinBackStepSchema = z.object({
  productId: z.string().min(1),
  referenceName: z.string().min(1).max(64),
  offerId: z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/),
  offerMode: OfferModeSchema,
  duration: OfferDurationSchema,
  periodCount: z.number().int().min(1).max(12),
  paidMonths: z.number().int().min(1).max(24),
  lapsedMonths: z.object({ minimum: z.number().int().min(0), maximum: z.number().int().min(1) }),
  waitMonths: z.number().int().min(0).max(24).optional(),
  startDate: Day,
  endDate: Day.optional(),
  priority: z.enum(['HIGH', 'NORMAL']),
  promoted: z.boolean(),
  usdPrice: Usd.optional(),
});
export const PageTestStepSchema = z.object({
  name: z.string().min(1).max(64),
  trafficProportion: z.number().int().min(1).max(100),
  treatments: z
    .array(z.object({ name: z.string().min(1).max(64), appIconName: z.string().optional() }))
    .min(1)
    .max(3),
});

const LENGTH: Record<string, string> = {
  THREE_DAYS: '3 days',
  ONE_WEEK: '1 week',
  TWO_WEEKS: '2 weeks',
  ONE_MONTH: '1 month',
  TWO_MONTHS: '2 months',
  THREE_MONTHS: '3 months',
  SIX_MONTHS: '6 months',
  ONE_YEAR: '1 year',
};
const what = (o: {
  offerMode: string;
  duration: string;
  periods: number;
  usdPrice?: string | undefined;
}) => {
  const len = LENGTH[o.duration] ?? o.duration;
  if (o.offerMode === 'FREE_TRIAL') return `${len} free`;
  if (o.offerMode === 'PAY_UP_FRONT') return `$${o.usdPrice ?? ''} for ${len}`;
  return `$${o.usdPrice ?? ''} per ${len} for ${o.periods} period${o.periods === 1 ? '' : 's'}`;
};
const WHO: Record<string, string> = { NEW: 'new', EXISTING: 'current', EXPIRED: 'lapsed' };

function titleOf(appName: string, codes: number, winBacks: number, tests: number) {
  const offers = codes + winBacks;
  const parts = [
    offers ? `${offers} offer${offers === 1 ? '' : 's'}` : null,
    tests ? `${tests} product page test${tests === 1 ? '' : 's'}` : null,
  ].filter(Boolean);
  return `Set up ${parts.join(' and ')} for ${appName}`;
}

/**
 * Offer codes, win-back offers and product page tests as one plan. Existing
 * ones (same name or offer id) show as unchanged; nothing is edited or
 * removed, and a test is created but never started.
 */
export function buildOffersPlan(input: {
  appId: string;
  appName: string;
  /** YYYY-MM-DD, for checking dates. */
  today: string;
  existing: {
    offerCodes: Record<string, string[]>;
    winBackIds: Record<string, string[]>;
    tests: string[];
  };
  offerCodes: OfferCodeDraft[];
  winBacks: WinBackDraft[];
  tests: ProductPageTestDraft[];
  goal?: string;
}): Plan {
  if (!input.offerCodes.length && !input.winBacks.length && !input.tests.length)
    throw appError('INVALID_INPUT', 'Add at least one offer or test.');
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'offers',
    title: titleOf(
      input.appName,
      input.offerCodes.length,
      input.winBacks.length,
      input.tests.length,
    ),
    goal: input.goal ?? 'Win and win back subscribers',
  });
  for (const o of input.offerCodes) {
    const exists = (input.existing.offerCodes[o.productId] ?? []).includes(o.name);
    plan.add({
      kind: OFFER_STEP.code,
      input: {
        productId: o.productId,
        name: o.name,
        customerEligibilities: o.customers,
        offerEligibility: o.stackWithIntro ? 'STACK_WITH_INTRO_OFFERS' : 'REPLACE_INTRO_OFFERS',
        offerMode: o.offerMode,
        duration: o.duration,
        numberOfPeriods: o.periods,
        ...(o.usdPrice ? { usdPrice: o.usdPrice } : {}),
      },
      change: exists ? 'unchanged' : 'create',
      group: `Offer codes · ${o.productId}`,
      title: exists ? `Offer code “${o.name}” already exists` : `Create offer code “${o.name}”`,
      detail: `${what(o)} · for ${o.customers.map((c) => WHO[c]).join(', ')} subscribers`,
    });
    if (o.codes) {
      if (o.codes.expires <= input.today)
        throw appError('INVALID_INPUT', `Codes for “${o.name}” must expire after today.`);
      plan.add({
        kind: OFFER_STEP.oneTimeCodes,
        input: {
          productId: o.productId,
          offerName: o.name,
          numberOfCodes: o.codes.count,
          expirationDate: o.codes.expires,
        },
        change: 'create',
        group: `Offer codes · ${o.productId}`,
        title: `Generate ${o.codes.count.toLocaleString('en-US')} one-time codes`,
        detail: `Expire ${o.codes.expires} · download them in App Store Connect`,
      });
    }
  }
  for (const w of input.winBacks) {
    if (w.startDate < input.today)
      throw appError('INVALID_INPUT', `“${w.referenceName}” can’t start in the past.`);
    if (w.endDate && w.endDate <= w.startDate)
      throw appError('INVALID_INPUT', `“${w.referenceName}” must end after it starts.`);
    const exists = (input.existing.winBackIds[w.productId] ?? []).includes(w.offerId);
    plan.add({
      kind: OFFER_STEP.winBack,
      input: {
        productId: w.productId,
        referenceName: w.referenceName,
        offerId: w.offerId,
        offerMode: w.offerMode,
        duration: w.duration,
        periodCount: w.periods,
        paidMonths: w.paidMonths,
        lapsedMonths: w.lapsedMonths,
        ...(w.waitMonths !== undefined ? { waitMonths: w.waitMonths } : {}),
        startDate: w.startDate,
        ...(w.endDate ? { endDate: w.endDate } : {}),
        priority: w.priority,
        promoted: w.promoted,
        ...(w.usdPrice ? { usdPrice: w.usdPrice } : {}),
      },
      change: exists ? 'unchanged' : 'create',
      group: `Win-back offers · ${w.productId}`,
      title: exists
        ? `Win-back “${w.referenceName}” already exists`
        : `Create win-back offer “${w.referenceName}”`,
      detail: `${what(w)} · lapsed ${w.lapsedMonths.minimum}–${w.lapsedMonths.maximum} months after paying ${w.paidMonths}+ · from ${w.startDate}${w.endDate ? ` to ${w.endDate}` : ''}`,
    });
  }
  for (const t of input.tests) {
    const exists = input.existing.tests.includes(t.name);
    plan.add({
      kind: OFFER_STEP.pageTest,
      input: { name: t.name, trafficProportion: t.trafficPercent, treatments: t.treatments },
      change: exists ? 'update' : 'create',
      group: 'Product page tests',
      title: `${exists ? 'Add treatments to' : 'Create'} product page test “${t.name}”`,
      detail: `${t.trafficPercent}% of traffic · ${t.treatments.map((x) => x.name).join(', ')} · not started: add screenshots and start it in App Store Connect`,
    });
  }
  return plan.finalize();
}
