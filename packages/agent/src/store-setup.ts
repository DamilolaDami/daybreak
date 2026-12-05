import type { Catalog, Plan, PlayCatalog, SubscriptionSetup } from '@daybreak/contracts';
import { PlanBuilder } from './plan-builder';
import { addPlaySubscriptionSteps } from './play-subscription-plan';

/** Step kinds the worker knows how to apply for App Store subscriptions. */
export const ASC_STEP = {
  group: 'asc.group.ensure',
  subscription: 'asc.subscription.ensure',
  availability: 'asc.subscription.availability',
  price: 'asc.subscription.price',
  trial: 'asc.subscription.trial',
} as const;

const PERIOD_WORDS: Record<string, string> = {
  ONE_WEEK: 'week',
  ONE_MONTH: 'month',
  TWO_MONTHS: '2 months',
  THREE_MONTHS: '3 months',
  SIX_MONTHS: '6 months',
  ONE_YEAR: 'year',
};
const DURATION_WORDS: Record<string, string> = {
  THREE_DAYS: '3-day',
  ONE_WEEK: '1-week',
  TWO_WEEKS: '2-week',
  ONE_MONTH: '1-month',
  TWO_MONTHS: '2-month',
  THREE_MONTHS: '3-month',
  SIX_MONTHS: '6-month',
  ONE_YEAR: '1-year',
};
export const periodWords = (p: string | null) => (p ? (PERIOD_WORDS[p] ?? p) : '');
export const trialWords = (d: string) => DURATION_WORDS[d] ?? d;

/**
 * Turn a proposed subscription setup into a plan, diffed against each
 * store's live catalog. Never destructive: existing groups, subscriptions,
 * prices and offers are left as they are.
 */
export function buildSubscriptionPlan(input: {
  appId: string;
  appName: string;
  setup: SubscriptionSetup;
  /** App Store catalog; required when the setup includes the App Store. */
  catalog: Catalog;
  /** Google Play catalog; required when the setup includes Google Play. */
  playCatalog?: PlayCatalog;
  goal?: string;
  now?: number;
}): Plan {
  const { setup, catalog } = input;
  const subs = setup.subscriptions;
  const both = setup.stores.includes('app_store') && setup.stores.includes('google_play');
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'store-setup',
    title: `Set up ${subs.length} subscription${subs.length === 1 ? '' : 's'} for ${input.appName}`,
    goal:
      input.goal ??
      `Set up subscriptions in ${both ? 'App Store Connect and Google Play' : setup.stores.includes('google_play') ? 'Google Play' : 'App Store Connect'}`,
    ...(input.now !== undefined ? { now: input.now } : {}),
  });
  if (setup.stores.includes('app_store'))
    addAppStoreSteps(plan, setup, catalog, both ? 'App Store · ' : '');
  if (setup.stores.includes('google_play'))
    addPlaySubscriptionSteps(plan, setup, input.playCatalog ?? [], both ? 'Google Play · ' : '');
  return plan.finalize();
}

function addAppStoreSteps(
  plan: PlanBuilder,
  setup: SubscriptionSetup,
  catalog: Catalog,
  prefix: string,
): void {
  const subs = setup.subscriptions;

  const group = catalog.find((g) => g.referenceName === setup.group.referenceName);
  plan.add({
    kind: ASC_STEP.group,
    input: {
      referenceName: setup.group.referenceName,
      displayName: setup.group.displayName,
      locale: setup.locale,
    },
    change: group ? 'unchanged' : 'create',
    group: `${prefix}Group · ${setup.group.displayName}`,
    title: group
      ? `Group “${setup.group.referenceName}” already exists`
      : `Create subscription group “${setup.group.displayName}”`,
    detail: group
      ? `Shown to customers as “${group.displayName ?? group.referenceName}”.`
      : `Reference name “${setup.group.referenceName}”, shown to customers as “${setup.group.displayName}”.`,
  });

  for (const s of subs) {
    const existing = catalog
      .flatMap((g) => g.subscriptions)
      .find((x) => x.productId === s.productId);
    const label = `${prefix}${s.displayName} · ${s.productId}`;
    const overrides = s.priceOverrides?.appStore ?? [];
    const per = periodWords(s.period);

    plan.add({
      kind: ASC_STEP.subscription,
      input: {
        groupReferenceName: setup.group.referenceName,
        productId: s.productId,
        name: s.name,
        period: s.period,
        level: s.level,
        familySharable: s.familySharable,
        displayName: s.displayName,
        description: s.description,
        locale: setup.locale,
      },
      change: existing ? 'unchanged' : 'create',
      group: label,
      title: existing
        ? `Subscription “${existing.name}” already exists`
        : `Create subscription “${s.name}”`,
      detail: existing
        ? `${existing.productId} · every ${periodWords(existing.period)} · ${existing.state.replaceAll('_', ' ').toLowerCase()}`
        : `Renews every ${per} · level ${s.level}${s.familySharable ? ' · Family Sharing' : ''} · “${s.displayName}”: ${s.description}`,
    });

    plan.add({
      kind: ASC_STEP.availability,
      input: { productId: s.productId },
      change: existing?.usdPrice ? 'unchanged' : 'create',
      group: label,
      title: existing?.usdPrice ? 'Already available' : 'Make it available in every territory',
      detail: existing?.usdPrice
        ? 'Availability is already set.'
        : 'Every App Store territory, including ones Apple adds later.',
    });

    const samePrice = existing?.usdPrice && Number(existing.usdPrice) === Number(s.usdPrice);
    plan.add({
      kind: ASC_STEP.price,
      input: { productId: s.productId, usdPrice: s.usdPrice, overrides },
      change: existing?.usdPrice ? 'unchanged' : 'create',
      group: label,
      title: existing?.usdPrice
        ? samePrice
          ? `Price is already $${existing.usdPrice} / ${per}`
          : `Price stays $${existing.usdPrice} / ${per}`
        : `Set the price to $${s.usdPrice} / ${per}`,
      detail: existing?.usdPrice
        ? samePrice
          ? 'Nothing to change.'
          : `You proposed $${s.usdPrice}. Changing a live price affects current subscribers, so Daybreak leaves it; change it in App Store Connect if you mean to.`
        : `US price; every other territory gets Apple’s equalized price for it.${overrides.length ? ` Hand-picked: ${overrides.map((o) => `${o.territory} ${o.price}`).join(', ')}.` : ''}`,
    });

    if (s.freeTrial) {
      plan.add({
        kind: ASC_STEP.trial,
        input: { productId: s.productId, duration: s.freeTrial, periods: 1 },
        change: existing?.introOffer ? 'unchanged' : 'create',
        group: label,
        title: existing?.introOffer
          ? 'An introductory offer already exists'
          : `Add a ${trialWords(s.freeTrial)} free trial`,
        detail: existing?.introOffer
          ? `${existing.introOffer.mode.replaceAll('_', ' ').toLowerCase()} · ${trialWords(existing.introOffer.duration)}`
          : 'For new subscribers, in every territory with a price.',
      });
    }
  }
}

/** One line for the chat card. */
export function planSummary(plan: Plan): string {
  const todo = plan.steps.filter((s) => s.change !== 'unchanged').length;
  const same = plan.steps.length - todo;
  const play = plan.steps.some((s) => s.kind.startsWith('play.'));
  const asc = plan.steps.some((s) => s.kind.startsWith('asc.'));
  const where =
    play && asc ? 'App Store Connect and Google Play' : play ? 'Google Play' : 'App Store Connect';
  return `${todo} change${todo === 1 ? '' : 's'} to ${where}${same ? `, ${same} already in place` : ''}`;
}
