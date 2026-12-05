import type { Catalog, Plan, PlayCatalog, PriceChange } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';

export const PRICE_STEP = {
  appStore: 'asc.subscription.price.change',
  googlePlay: 'play.baseplan.price.change',
} as const;

/**
 * Price changes for new subscribers, diffed against both catalogs. Every
 * real change is destructive (a second confirmation): it changes what new
 * customers pay. Existing subscribers always keep their price.
 */
export function buildPriceChangePlan(input: {
  appId: string;
  appName: string;
  catalog: Catalog;
  playCatalog: PlayCatalog;
  changes: PriceChange[];
  goal?: string;
  now?: number;
}): Plan {
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'price-change',
    title: `Change prices for new ${input.appName} subscribers`,
    goal: input.goal ?? 'Change subscription prices for new subscribers',
    ...(input.now !== undefined ? { now: input.now } : {}),
  });
  for (const c of input.changes) {
    if (c.stores.includes('app_store')) {
      const s = input.catalog
        .flatMap((g) => g.subscriptions)
        .find((x) => x.productId === c.productId);
      if (!s)
        throw appError(
          'INVALID_INPUT',
          `${c.productId} isn’t in App Store Connect. Call get_store_catalog.`,
        );
      if (!s.usdPrice)
        throw appError(
          'INVALID_INPUT',
          `${c.productId} has no price yet; set one with propose_subscription_setup.`,
        );
      const same = Number(s.usdPrice) === Number(c.usdPrice);
      plan.add({
        kind: PRICE_STEP.appStore,
        input: { productId: c.productId, usdPrice: c.usdPrice, startDate: c.startDate },
        change: same ? 'unchanged' : 'update',
        destructive: !same,
        group: `App Store · ${s.name} · ${c.productId}`,
        title: same
          ? `Already $${c.usdPrice} in the US`
          : `Change to $${c.usdPrice} for new subscribers`,
        detail: same
          ? 'Nothing to change.'
          : `Now $${s.usdPrice}. People already subscribed keep their price. Starts ${c.startDate ?? 'as soon as Apple processes it'}. Every other territory gets Apple’s equalized price for $${c.usdPrice}, in place of any hand-picked local prices.`,
      });
    }
    if (c.stores.includes('google_play')) {
      const p = input.playCatalog.find((x) => x.productId === c.productId);
      if (!p)
        throw appError(
          'INVALID_INPUT',
          `${c.productId} isn’t on Google Play. Call get_play_subscriptions.`,
        );
      const base = c.basePlanId
        ? p.basePlans.find((b) => b.basePlanId === c.basePlanId)
        : p.basePlans.length === 1
          ? p.basePlans[0]
          : undefined;
      if (!base)
        throw appError(
          'INVALID_INPUT',
          `Pick a base plan for ${c.productId}: ${p.basePlans.map((b) => b.basePlanId).join(', ')}.`,
        );
      const same = base.usdPrice !== null && Number(base.usdPrice) === Number(c.usdPrice);
      plan.add({
        kind: PRICE_STEP.googlePlay,
        input: { productId: c.productId, basePlanId: base.basePlanId, usdPrice: c.usdPrice },
        change: same ? 'unchanged' : 'update',
        destructive: !same,
        group: `Google Play · ${p.title ?? c.productId} · ${base.basePlanId}`,
        title: same
          ? `Already $${c.usdPrice} in the US`
          : `Change to $${c.usdPrice} for new subscribers`,
        detail: same
          ? 'Nothing to change.'
          : `Now ${base.usdPrice ? `$${base.usdPrice}` : 'no US price'}. People already subscribed keep their price; Daybreak never moves them. Every region gets Google’s converted price for $${c.usdPrice}, in place of hand-set regional prices. Takes effect right away.`,
      });
    }
  }
  return plan.finalize();
}
