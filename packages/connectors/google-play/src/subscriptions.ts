import { z } from 'zod';
import { appError } from '@daybreak/core';
import { PLAY_BASE } from './index';

/**
 * Google Play subscriptions (monetization API, regions version 2022/02).
 * Like the App Store side, every write is an "ensure": it reads first and
 * only creates what is missing, so re-applying a plan never duplicates and
 * never changes a live price.
 */
export interface PlayHttp {
  get(url: string, pkg: string): Promise<unknown>;
  writeJson(
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    pkg: string,
    body: unknown,
  ): Promise<{ ok: true; body: unknown } | { ok: false; conflict: true }>;
}

const REGIONS_VERSION = 'regionsVersion.version=2022%2F02';

const Money = z.object({
  currencyCode: z.string(),
  units: z.union([z.string(), z.number()]).optional(),
  nanos: z.number().optional(),
});
type Money = z.infer<typeof Money>;

const RawBasePlan = z.object({
  basePlanId: z.string(),
  state: z.string().optional(),
  autoRenewingBasePlanType: z.object({ billingPeriodDuration: z.string().optional() }).optional(),
  regionalConfigs: z
    .array(z.object({ regionCode: z.string(), price: Money.optional() }))
    .optional(),
  otherRegionsConfig: z.unknown().optional(),
});
const RawSubscription = z.object({
  productId: z.string(),
  listings: z
    .array(z.object({ languageCode: z.string(), title: z.string().optional() }))
    .optional(),
  basePlans: z.array(RawBasePlan).optional(),
});
type RawSubscription = z.infer<typeof RawSubscription>;
const SubscriptionList = z.object({
  subscriptions: z.array(RawSubscription).optional(),
  nextPageToken: z.string().optional(),
});
const OfferList = z.object({
  subscriptionOffers: z
    .array(z.object({ basePlanId: z.string(), offerId: z.string(), state: z.string().optional() }))
    .optional(),
  nextPageToken: z.string().optional(),
});
const Converted = z.object({
  convertedRegionPrices: z
    .record(z.string(), z.object({ regionCode: z.string(), price: Money }))
    .default({}),
  convertedOtherRegionsPrice: z.object({ usdPrice: Money, eurPrice: Money }).optional(),
});

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw appError('STORE_REJECTED', 'Google Play sent an unexpected response.');
  return r.data;
}

const app = (pkg: string) => `${PLAY_BASE}/applications/${encodeURIComponent(pkg)}`;
const sub = (pkg: string, productId: string) =>
  `${app(pkg)}/subscriptions/${encodeURIComponent(productId)}`;
const basePlan = (pkg: string, productId: string, basePlanId: string) =>
  `${sub(pkg, productId)}/basePlans/${encodeURIComponent(basePlanId)}`;

/** "9.99" in a currency → Google's Money. Prices were validated as decimals. */
export function toMoney(price: string, currencyCode: string): Money {
  const [units = '0', frac = ''] = price.split('.');
  return { currencyCode, units, nanos: Number(frac.padEnd(9, '0').slice(0, 9)) };
}

/** Google's Money → "9.99". */
export function fromMoney(m: Money): string {
  const units = String(m.units ?? '0');
  const cents = Math.round((m.nanos ?? 0) / 1e7);
  return `${units}.${String(cents).padStart(2, '0')}`;
}

/** Matches `PlayCatalog` in contracts; connectors map to it at the edge. */
export type PlayCatalog = {
  productId: string;
  title: string | null;
  basePlans: {
    basePlanId: string;
    state: string;
    billingPeriod: string | null;
    usdPrice: string | null;
    offerIds: string[];
  }[];
}[];

async function rawSubscriptions(http: PlayHttp, pkg: string): Promise<RawSubscription[]> {
  const out: RawSubscription[] = [];
  let token: string | undefined;
  for (let i = 0; i < 10; i++) {
    const page = parse(
      SubscriptionList,
      await http.get(
        `${app(pkg)}/subscriptions?pageSize=100${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`,
        pkg,
      ),
    );
    out.push(...(page.subscriptions ?? []));
    token = page.nextPageToken;
    if (!token) break;
  }
  return out;
}

async function offersOf(http: PlayHttp, pkg: string, productId: string) {
  const page = parse(
    OfferList,
    await http.get(`${sub(pkg, productId)}/basePlans/-/offers?pageSize=100`, pkg),
  );
  return page.subscriptionOffers ?? [];
}

/** Every subscription, its base plans, US prices and offers (read-only). */
export async function readPlayCatalog(http: PlayHttp, pkg: string): Promise<PlayCatalog> {
  const subs = await rawSubscriptions(http, pkg);
  return Promise.all(
    subs.map(async (s) => {
      const offers = s.basePlans?.length ? await offersOf(http, pkg, s.productId) : [];
      return {
        productId: s.productId,
        title: s.listings?.[0]?.title ?? null,
        basePlans: (s.basePlans ?? []).map((b) => {
          const us = b.regionalConfigs?.find((r) => r.regionCode === 'US')?.price;
          return {
            basePlanId: b.basePlanId,
            state: b.state ?? 'STATE_UNSPECIFIED',
            billingPeriod: b.autoRenewingBasePlanType?.billingPeriodDuration ?? null,
            usdPrice: us ? fromMoney(us) : null,
            offerIds: offers.filter((o) => o.basePlanId === b.basePlanId).map((o) => o.offerId),
          };
        }),
      };
    }),
  );
}

async function findSubscription(http: PlayHttp, pkg: string, productId: string) {
  return (await rawSubscriptions(http, pkg)).find((s) => s.productId === productId) ?? null;
}

export interface PlaySubscriptionInput {
  productId: string;
  basePlanId: string;
  /** ISO 8601 billing period, e.g. P1M. */
  billingPeriod: string;
  languageCode: string;
  title: string;
  description: string;
  usdPrice: string;
  overrides: { region: string; price: string }[];
}

/**
 * Create the subscription with one auto-renewing base plan, priced in every
 * region from Google's conversion of the US price, except regions the user
 * priced by hand. The base plan starts as a draft; activation is its own step.
 */
export async function ensurePlaySubscription(
  http: PlayHttp,
  pkg: string,
  input: PlaySubscriptionInput,
): Promise<{ created: boolean; regions: number }> {
  const existing = await findSubscription(http, pkg, input.productId);
  if (existing) {
    if (existing.basePlans?.some((b) => b.basePlanId === input.basePlanId))
      return { created: false, regions: 0 };
    throw appError(
      'STORE_REJECTED',
      `${input.productId} already exists on Google Play without a “${input.basePlanId}” base plan. Daybreak doesn’t change existing subscriptions; add the base plan in Play Console.`,
    );
  }

  const res = await http.writeJson('POST', `${app(pkg)}/pricing:convertRegionPrices`, pkg, {
    price: toMoney(input.usdPrice, 'USD'),
  });
  if (!res.ok) throw appError('STORE_REJECTED', 'Google Play could not convert the price.');
  const converted = parse(Converted, res.body);
  const prices = new Map(
    Object.values(converted.convertedRegionPrices).map((r) => [r.regionCode, r.price]),
  );
  for (const o of input.overrides) {
    const local = prices.get(o.region);
    if (!local)
      throw appError('INVALID_INPUT', `Google Play doesn’t sell subscriptions in ${o.region}.`);
    prices.set(o.region, toMoney(o.price, local.currencyCode));
  }
  if (!prices.has('US')) prices.set('US', toMoney(input.usdPrice, 'USD'));

  const body = {
    packageName: pkg,
    productId: input.productId,
    listings: [
      { languageCode: input.languageCode, title: input.title, description: input.description },
    ],
    basePlans: [
      {
        basePlanId: input.basePlanId,
        autoRenewingBasePlanType: { billingPeriodDuration: input.billingPeriod },
        regionalConfigs: [...prices].map(([regionCode, price]) => ({
          regionCode,
          newSubscriberAvailability: true,
          price,
        })),
        ...(converted.convertedOtherRegionsPrice
          ? {
              otherRegionsConfig: {
                ...converted.convertedOtherRegionsPrice,
                newSubscriberAvailability: true,
              },
            }
          : {}),
      },
    ],
  };
  const created = await http.writeJson(
    'POST',
    `${app(pkg)}/subscriptions?productId=${encodeURIComponent(input.productId)}&${REGIONS_VERSION}`,
    pkg,
    body,
  );
  return { created: created.ok, regions: prices.size };
}

/** Make a draft base plan available for purchase. */
export async function activatePlayBasePlan(
  http: PlayHttp,
  pkg: string,
  input: { productId: string; basePlanId: string },
): Promise<{ changed: boolean }> {
  const s = await findSubscription(http, pkg, input.productId);
  const plan = s?.basePlans?.find((b) => b.basePlanId === input.basePlanId);
  if (!plan)
    throw appError('NOT_FOUND', `${input.productId} / ${input.basePlanId} isn’t on Google Play.`);
  if (plan.state === 'ACTIVE') return { changed: false };
  await http.writeJson(
    'POST',
    `${basePlan(pkg, input.productId, input.basePlanId)}:activate`,
    pkg,
    {
      packageName: pkg,
      productId: input.productId,
      basePlanId: input.basePlanId,
    },
  );
  return { changed: true };
}

/**
 * A free trial for people who never had this subscription, in every region
 * the base plan sells in, then activated.
 */
export async function ensurePlayTrial(
  http: PlayHttp,
  pkg: string,
  input: { productId: string; basePlanId: string; offerId: string; duration: string },
): Promise<{ created: boolean; activated: boolean }> {
  const s = await findSubscription(http, pkg, input.productId);
  const plan = s?.basePlans?.find((b) => b.basePlanId === input.basePlanId);
  if (!plan)
    throw appError('NOT_FOUND', `${input.productId} / ${input.basePlanId} isn’t on Google Play.`);
  const offer = (await offersOf(http, pkg, input.productId)).find(
    (o) => o.basePlanId === input.basePlanId && o.offerId === input.offerId,
  );
  const offerUrl = `${basePlan(pkg, input.productId, input.basePlanId)}/offers`;
  let created = false;
  if (!offer) {
    const regions = (plan.regionalConfigs ?? []).map((r) => r.regionCode);
    const other = plan.otherRegionsConfig !== undefined;
    const res = await http.writeJson(
      'POST',
      `${offerUrl}?offerId=${encodeURIComponent(input.offerId)}&${REGIONS_VERSION}`,
      pkg,
      {
        packageName: pkg,
        productId: input.productId,
        basePlanId: input.basePlanId,
        offerId: input.offerId,
        phases: [
          {
            recurrenceCount: 1,
            duration: input.duration,
            regionalConfigs: regions.map((regionCode) => ({ regionCode, free: {} })),
            ...(other ? { otherRegionsConfig: { free: {} } } : {}),
          },
        ],
        targeting: { acquisitionRule: { scope: { thisSubscription: {} } } },
        regionalConfigs: regions.map((regionCode) => ({
          regionCode,
          newSubscriberAvailability: true,
        })),
        ...(other ? { otherRegionsConfig: { otherRegionsNewSubscriberAvailability: true } } : {}),
      },
    );
    created = res.ok;
  }
  if (offer?.state === 'ACTIVE') return { created, activated: false };
  await http.writeJson('POST', `${offerUrl}/${encodeURIComponent(input.offerId)}:activate`, pkg, {
    packageName: pkg,
    productId: input.productId,
    basePlanId: input.basePlanId,
    offerId: input.offerId,
  });
  return { created, activated: true };
}

const LooseSubscription = z
  .object({
    productId: z.string(),
    basePlans: z
      .array(
        z
          .object({
            basePlanId: z.string(),
            regionalConfigs: z
              .array(z.object({ regionCode: z.string(), price: Money.optional() }).passthrough())
              .optional(),
            otherRegionsConfig: z.object({}).passthrough().optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();

/**
 * Change a base plan's prices for new subscribers: every region gets Google's
 * conversion of the new US price. Existing subscribers stay on their price
 * (Play keeps them in a legacy price cohort; Daybreak never migrates them).
 */
export async function changePlayPriceForNewSubscribers(
  http: PlayHttp,
  pkg: string,
  input: { productId: string; basePlanId: string; usdPrice: string },
): Promise<{ changed: boolean; regions: number }> {
  const raw = parse(LooseSubscription, await http.get(sub(pkg, input.productId), pkg));
  const plan = raw.basePlans?.find((b) => b.basePlanId === input.basePlanId);
  if (!plan)
    throw appError('NOT_FOUND', `${input.productId} / ${input.basePlanId} isn’t on Google Play.`);
  const us = plan.regionalConfigs?.find((r) => r.regionCode === 'US')?.price;
  if (us && fromMoney(us) === Number(input.usdPrice).toFixed(2))
    return { changed: false, regions: 0 };

  const res = await http.writeJson('POST', `${app(pkg)}/pricing:convertRegionPrices`, pkg, {
    price: toMoney(input.usdPrice, 'USD'),
  });
  if (!res.ok) throw appError('STORE_REJECTED', 'Google Play could not convert the price.');
  const converted = parse(Converted, res.body);
  const prices = new Map(
    Object.values(converted.convertedRegionPrices).map((r) => [r.regionCode, r.price]),
  );
  let regions = 0;
  const regionalConfigs = (plan.regionalConfigs ?? []).map((c) => {
    const price = c.regionCode === 'US' ? toMoney(input.usdPrice, 'USD') : prices.get(c.regionCode);
    if (!price) return c;
    regions++;
    return { ...c, price };
  });
  const basePlans = (raw.basePlans ?? []).map((b) =>
    b.basePlanId === input.basePlanId
      ? {
          ...b,
          regionalConfigs,
          ...(b.otherRegionsConfig && converted.convertedOtherRegionsPrice
            ? {
                otherRegionsConfig: {
                  ...b.otherRegionsConfig,
                  ...converted.convertedOtherRegionsPrice,
                },
              }
            : {}),
        }
      : b,
  );
  const patched = await http.writeJson(
    'PATCH',
    `${sub(pkg, input.productId)}?updateMask=basePlans&${REGIONS_VERSION}`,
    pkg,
    { ...raw, packageName: pkg, basePlans },
  );
  if (!patched.ok) throw appError('STORE_REJECTED', 'Google Play rejected the price change.');
  return { changed: true, regions };
}
