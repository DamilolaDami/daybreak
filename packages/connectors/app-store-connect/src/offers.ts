import { appError } from '@daybreak/core';
import { one, parse, q, rel, str, type R } from './release-shared';
import { priceTargets, requireSubscription, type AscHttp } from './subscriptions';

/**
 * Subscription offer codes (promo codes) and win-back offers, from Apple's
 * App Store Connect OpenAPI spec 4.6.1. Every write is an "ensure": an offer
 * that already exists (same name / offer id) is left alone.
 */
export const OFFER_MODES = ['FREE_TRIAL', 'PAY_AS_YOU_GO', 'PAY_UP_FRONT'] as const;
export type OfferMode = (typeof OFFER_MODES)[number];
export const OFFER_CODE_DURATIONS = [
  'THREE_DAYS',
  'ONE_WEEK',
  'TWO_WEEKS',
  'ONE_MONTH',
  'TWO_MONTHS',
  'THREE_MONTHS',
  'SIX_MONTHS',
  'ONE_YEAR',
] as const;
export type OfferCodeDuration = (typeof OFFER_CODE_DURATIONS)[number];
export type CustomerEligibility = 'NEW' | 'EXISTING' | 'EXPIRED';

export interface OfferCodeSummary {
  id: string;
  name: string;
  offerMode: string;
  duration: string;
  numberOfPeriods: number | null;
  customerEligibilities: string[];
  active: boolean | null;
  totalNumberOfCodes: number | null;
}
export interface WinBackSummary {
  id: string;
  referenceName: string;
  offerId: string;
  offerMode: string;
  duration: string;
  periodCount: number | null;
  startDate: string | null;
  endDate: string | null;
  priority: string | null;
}

const num = (r: R, k: string) =>
  typeof r.attributes?.[k] === 'number' ? (r.attributes[k] as number) : null;
const strs = (r: R, k: string) =>
  Array.isArray(r.attributes?.[k])
    ? (r.attributes[k] as unknown[]).filter((x): x is string => typeof x === 'string')
    : [];

/** A subscription's offer codes and win-back offers (read-only). */
export async function readOffers(http: AscHttp, ascAppId: string, productId: string) {
  const id = encodeURIComponent(await requireSubscription(http, ascAppId, productId));
  const [codes, winBacks] = await Promise.all([
    http.get(q(`/v1/subscriptions/${id}/offerCodes`, { limit: 200 })),
    http.get(q(`/v1/subscriptions/${id}/winBackOffers`, { limit: 200 })),
  ]);
  return {
    offerCodes: parse(codes).data.map((r): OfferCodeSummary => ({
      id: r.id,
      name: str(r, 'name') ?? '',
      offerMode: str(r, 'offerMode') ?? '',
      duration: str(r, 'duration') ?? '',
      numberOfPeriods: num(r, 'numberOfPeriods'),
      customerEligibilities: strs(r, 'customerEligibilities'),
      active: typeof r.attributes?.active === 'boolean' ? r.attributes.active : null,
      totalNumberOfCodes: num(r, 'totalNumberOfCodes'),
    })),
    winBackOffers: parse(winBacks).data.map((r): WinBackSummary => ({
      id: r.id,
      referenceName: str(r, 'referenceName') ?? '',
      offerId: str(r, 'offerId') ?? '',
      offerMode: str(r, 'offerMode') ?? '',
      duration: str(r, 'duration') ?? '',
      periodCount: num(r, 'periodCount'),
      startDate: str(r, 'startDate'),
      endDate: str(r, 'endDate'),
      priority: str(r, 'priority'),
    })),
  };
}

/**
 * The offer's price in every territory the subscription is sold in. A free
 * trial has no price: each territory is listed without a price point. A paid
 * offer uses Apple's equalized point for a US price, like the subscription.
 */
async function offerPrices(
  http: AscHttp,
  ascAppId: string,
  productId: string,
  mode: OfferMode,
  usdPrice: string | undefined,
) {
  const subscriptionId = await requireSubscription(http, ascAppId, productId);
  const sold = new Set(
    parse(
      await http.get(
        q(`/v1/subscriptions/${encodeURIComponent(subscriptionId)}/prices`, {
          include: 'territory',
          'fields[subscriptionPrices]': 'territory',
          limit: 200,
        }),
      ),
    ).data.flatMap((p) => rel(p, 'territory')),
  );
  if (sold.size === 0)
    throw appError('INVALID_INPUT', `Set a price for ${productId} before adding offers.`);
  if (mode === 'FREE_TRIAL')
    return { subscriptionId, prices: [...sold].map((territory) => ({ territory, pointId: null })) };
  if (!usdPrice) throw appError('INVALID_INPUT', 'A paid offer needs its US price.');
  const { targets } = await priceTargets(http, ascAppId, { productId, usdPrice });
  return {
    subscriptionId,
    prices: targets
      .filter((t) => sold.has(t.territory))
      .map((t) => ({ territory: t.territory, pointId: t.pointId })),
  };
}

const inlinePrices = (type: string, prices: { territory: string; pointId: string | null }[]) =>
  prices.map((p, i) => ({
    type,
    id: `\${price-${i}}`,
    relationships: {
      territory: one('territories', p.territory),
      ...(p.pointId ? { subscriptionPricePoint: one('subscriptionPricePoints', p.pointId) } : {}),
    },
  }));

export interface OfferCodeInput {
  productId: string;
  name: string;
  customerEligibilities: CustomerEligibility[];
  offerEligibility: 'STACK_WITH_INTRO_OFFERS' | 'REPLACE_INTRO_OFFERS';
  offerMode: OfferMode;
  duration: OfferCodeDuration;
  numberOfPeriods: number;
  usdPrice?: string;
}

/** Create an offer code (the offer itself, no codes yet) unless one with this name exists. */
export async function ensureOfferCode(http: AscHttp, ascAppId: string, i: OfferCodeInput) {
  const existing = (await readOffers(http, ascAppId, i.productId)).offerCodes.find(
    (c) => c.name === i.name,
  );
  if (existing) return { offerCodeId: existing.id, created: false };
  const { subscriptionId, prices } = await offerPrices(
    http,
    ascAppId,
    i.productId,
    i.offerMode,
    i.usdPrice,
  );
  const included = inlinePrices('subscriptionOfferCodePrices', prices);
  const res = parse(
    await http.post('/v1/subscriptionOfferCodes', {
      data: {
        type: 'subscriptionOfferCodes',
        attributes: {
          name: i.name,
          customerEligibilities: i.customerEligibilities,
          offerEligibility: i.offerEligibility,
          offerMode: i.offerMode,
          duration: i.duration,
          numberOfPeriods: i.numberOfPeriods,
        },
        relationships: {
          subscription: one('subscriptions', subscriptionId),
          prices: { data: included.map(({ type, id }) => ({ type, id })) },
        },
      },
      included,
    }),
  );
  const id = res.data[0]?.id;
  if (!id) throw appError('STORE_REJECTED', 'App Store Connect didn’t return the new offer code.');
  return { offerCodeId: id, created: true };
}

/**
 * Generate a batch of one-time codes for an offer code (found by name). A
 * batch with the same size and expiry is taken as already generated, so a
 * retry never doubles the codes.
 */
export async function ensureOneTimeCodes(
  http: AscHttp,
  ascAppId: string,
  i: { productId: string; offerName: string; numberOfCodes: number; expirationDate: string },
) {
  const code = (await readOffers(http, ascAppId, i.productId)).offerCodes.find(
    (c) => c.name === i.offerName,
  );
  if (!code) throw appError('NOT_FOUND', `No offer code named “${i.offerName}”.`);
  const batches = parse(
    await http.get(
      q(`/v1/subscriptionOfferCodes/${encodeURIComponent(code.id)}/oneTimeUseCodes`, {
        limit: 200,
      }),
    ),
  ).data;
  if (
    batches.some(
      (b) =>
        num(b, 'numberOfCodes') === i.numberOfCodes &&
        str(b, 'expirationDate') === i.expirationDate,
    )
  )
    return { created: false };
  await http.post('/v1/subscriptionOfferCodeOneTimeUseCodes', {
    data: {
      type: 'subscriptionOfferCodeOneTimeUseCodes',
      attributes: {
        numberOfCodes: i.numberOfCodes,
        expirationDate: i.expirationDate,
        environment: 'PRODUCTION',
      },
      relationships: { offerCode: one('subscriptionOfferCodes', code.id) },
    },
  });
  return { created: true };
}

export interface WinBackInput {
  productId: string;
  referenceName: string;
  offerId: string;
  offerMode: OfferMode;
  duration: OfferCodeDuration;
  periodCount: number;
  /** Customers who paid at least this many months before lapsing. */
  paidMonths: number;
  /** Lapsed between these many months ago. */
  lapsedMonths: { minimum: number; maximum: number };
  waitMonths?: number;
  startDate: string;
  endDate?: string;
  priority: 'HIGH' | 'NORMAL';
  promoted: boolean;
  usdPrice?: string;
}

/** Create a win-back offer unless one with this offer id exists. */
export async function ensureWinBackOffer(http: AscHttp, ascAppId: string, i: WinBackInput) {
  const existing = (await readOffers(http, ascAppId, i.productId)).winBackOffers.find(
    (w) => w.offerId === i.offerId,
  );
  if (existing) return { winBackOfferId: existing.id, created: false };
  const { subscriptionId, prices } = await offerPrices(
    http,
    ascAppId,
    i.productId,
    i.offerMode,
    i.usdPrice,
  );
  // The spec's inline price omits relationships; the price resource has these two.
  const included = inlinePrices('winBackOfferPrices', prices);
  const res = parse(
    await http.post('/v1/winBackOffers', {
      data: {
        type: 'winBackOffers',
        attributes: {
          referenceName: i.referenceName,
          offerId: i.offerId,
          offerMode: i.offerMode,
          duration: i.duration,
          periodCount: i.periodCount,
          customerEligibilityPaidSubscriptionDurationInMonths: i.paidMonths,
          customerEligibilityTimeSinceLastSubscribedInMonths: i.lapsedMonths,
          ...(i.waitMonths !== undefined
            ? { customerEligibilityWaitBetweenOffersInMonths: i.waitMonths }
            : {}),
          startDate: i.startDate,
          ...(i.endDate ? { endDate: i.endDate } : {}),
          priority: i.priority,
          promotionIntent: i.promoted ? 'USE_AUTO_GENERATED_ASSETS' : 'NOT_PROMOTED',
        },
        relationships: {
          subscription: one('subscriptions', subscriptionId),
          prices: { data: included.map(({ type, id }) => ({ type, id })) },
        },
      },
      included,
    }),
  );
  const id = res.data[0]?.id;
  if (!id)
    throw appError('STORE_REJECTED', 'App Store Connect didn’t return the new win-back offer.');
  return { winBackOfferId: id, created: true };
}

/**
 * A product page test (Product Page Optimization) with named treatments,
 * not started. Treatment screenshots are added and the test is started in
 * App Store Connect; an icon treatment names an alternate icon in the build.
 */
export async function ensureProductPageTest(
  http: AscHttp,
  ascAppId: string,
  i: {
    name: string;
    trafficProportion: number;
    treatments: { name: string; appIconName?: string }[];
  },
) {
  const app = encodeURIComponent(ascAppId);
  const tests = parse(
    await http.get(
      q(`/v1/apps/${app}/appStoreVersionExperimentsV2`, {
        include: 'appStoreVersionExperimentTreatments',
        limit: 50,
      }),
    ),
  );
  let test = tests.data.find((t) => str(t, 'name') === i.name);
  if (!test) {
    test = parse(
      await http.post('/v2/appStoreVersionExperiments', {
        data: {
          type: 'appStoreVersionExperiments',
          attributes: { name: i.name, platform: 'IOS', trafficProportion: i.trafficProportion },
          relationships: { app: one('apps', ascAppId) },
        },
      }),
    ).data[0];
    if (!test) throw appError('STORE_REJECTED', 'App Store Connect didn’t return the new test.');
  }
  const testId = test.id;
  const have = new Set(
    rel(test, 'appStoreVersionExperimentTreatments')
      .map((id) =>
        tests.included.find((r) => r.id === id && r.type === 'appStoreVersionExperimentTreatments'),
      )
      .map((r) => (r ? str(r, 'name') : null)),
  );
  let added = 0;
  for (const t of i.treatments) {
    if (have.has(t.name)) continue;
    await http.post('/v1/appStoreVersionExperimentTreatments', {
      data: {
        type: 'appStoreVersionExperimentTreatments',
        attributes: { name: t.name, ...(t.appIconName ? { appIconName: t.appIconName } : {}) },
        relationships: { appStoreVersionExperimentV2: one('appStoreVersionExperiments', testId) },
      },
    });
    added++;
  }
  return { testId, treatmentsAdded: added };
}
