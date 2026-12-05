import type { PlayCatalog, SubscriptionSetup } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { PlanBuilder } from './plan-builder';

/** Step kinds the worker knows how to apply for Google Play subscriptions. */
export const PLAY_STEP = {
  subscription: 'play.subscription.ensure',
  activate: 'play.baseplan.activate',
  trial: 'play.subscription.trial',
} as const;

type Period = SubscriptionSetup['subscriptions'][number]['period'];
type Trial = NonNullable<SubscriptionSetup['subscriptions'][number]['freeTrial']>;

/** Apple-style period → Play's ISO 8601 billing period and a readable base plan id. */
const PLAY_PERIOD: Record<Period, { iso: string; basePlanId: string; words: string }> = {
  ONE_WEEK: { iso: 'P1W', basePlanId: 'weekly', words: 'week' },
  ONE_MONTH: { iso: 'P1M', basePlanId: 'monthly', words: 'month' },
  TWO_MONTHS: { iso: 'P2M', basePlanId: 'every-2-months', words: '2 months' },
  THREE_MONTHS: { iso: 'P3M', basePlanId: 'quarterly', words: '3 months' },
  SIX_MONTHS: { iso: 'P6M', basePlanId: 'every-6-months', words: '6 months' },
  ONE_YEAR: { iso: 'P1Y', basePlanId: 'yearly', words: 'year' },
};
const PLAY_TRIAL: Record<Trial, { iso: string; words: string }> = {
  THREE_DAYS: { iso: 'P3D', words: '3-day' },
  ONE_WEEK: { iso: 'P1W', words: '1-week' },
  TWO_WEEKS: { iso: 'P2W', words: '2-week' },
  ONE_MONTH: { iso: 'P1M', words: '1-month' },
  TWO_MONTHS: { iso: 'P2M', words: '2-month' },
  THREE_MONTHS: { iso: 'P3M', words: '3-month' },
  SIX_MONTHS: { iso: 'P6M', words: '6-month' },
  ONE_YEAR: { iso: 'P1Y', words: '1-year' },
};
export const PLAY_TRIAL_OFFER_ID = 'free-trial';

/** Play product ids: lowercase letters, digits, dots and underscores, starting with a letter or digit. */
const PLAY_PRODUCT_ID = /^[a-z0-9][a-z0-9_.]{0,139}$/;

const overridesText = (o: { region: string; price: string }[]) =>
  o.length ? ` Hand-picked: ${o.map((x) => `${x.region} ${x.price}`).join(', ')}.` : '';

/**
 * Add Google Play steps for a proposed setup, diffed against the live Play
 * catalog. Play has no subscription groups: each proposed subscription
 * becomes one Play subscription with one auto-renewing base plan.
 */
export function addPlaySubscriptionSteps(
  plan: PlanBuilder,
  setup: SubscriptionSetup,
  catalog: PlayCatalog,
  groupPrefix: string,
): void {
  for (const s of setup.subscriptions) {
    if (!PLAY_PRODUCT_ID.test(s.productId)) {
      throw appError(
        'INVALID_INPUT',
        `${s.productId} can’t be a Google Play product id: use lowercase letters, digits, dots and underscores.`,
      );
    }
    const period = PLAY_PERIOD[s.period];
    const existing = catalog.find((p) => p.productId === s.productId);
    const base = existing?.basePlans.find((b) => b.basePlanId === period.basePlanId);
    if (existing && !base) {
      throw appError(
        'INVALID_INPUT',
        `${s.productId} already exists on Google Play with base plans ${existing.basePlans.map((b) => b.basePlanId).join(', ') || 'none'}. Daybreak won’t change it; leave it out of the Google Play setup.`,
      );
    }
    const group = `${groupPrefix}${s.displayName} · ${s.productId}`;
    const overrides = s.priceOverrides?.googlePlay ?? [];

    plan.add({
      kind: PLAY_STEP.subscription,
      input: {
        productId: s.productId,
        basePlanId: period.basePlanId,
        billingPeriod: period.iso,
        languageCode: setup.locale,
        title: s.displayName,
        description: s.description,
        usdPrice: s.usdPrice,
        overrides,
      },
      change: base ? 'unchanged' : 'create',
      group,
      title: base
        ? `Subscription “${existing?.title ?? s.productId}” already exists`
        : `Create subscription “${s.displayName}” with a ${period.basePlanId} base plan`,
      detail: base
        ? `Base plan ${base.basePlanId}${base.usdPrice ? ` · $${base.usdPrice} in the US` : ''} · ${base.state.toLowerCase()}. Daybreak leaves its prices as they are.`
        : `Renews every ${period.words} · $${s.usdPrice} in the US; every other region gets Google’s converted price.${overridesText(overrides)}`,
    });

    plan.add({
      kind: PLAY_STEP.activate,
      input: { productId: s.productId, basePlanId: period.basePlanId },
      change: base?.state === 'ACTIVE' ? 'unchanged' : 'create',
      group,
      title:
        base?.state === 'ACTIVE'
          ? 'Already available to buy'
          : 'Make the base plan available to buy',
      detail:
        base?.state === 'ACTIVE'
          ? 'The base plan is active.'
          : 'Activates the base plan so customers can subscribe once your app’s billing code ships.',
    });

    if (s.freeTrial) {
      const trial = PLAY_TRIAL[s.freeTrial];
      const has = base?.offerIds.includes(PLAY_TRIAL_OFFER_ID) ?? false;
      plan.add({
        kind: PLAY_STEP.trial,
        input: {
          productId: s.productId,
          basePlanId: period.basePlanId,
          offerId: PLAY_TRIAL_OFFER_ID,
          duration: trial.iso,
        },
        change: has ? 'unchanged' : 'create',
        group,
        title: has ? 'The free-trial offer already exists' : `Add a ${trial.words} free trial`,
        detail: has
          ? `Offer “${PLAY_TRIAL_OFFER_ID}” on the ${period.basePlanId} base plan.`
          : 'For people who never had this subscription, in every region the base plan sells in.',
      });
    }
  }
}
