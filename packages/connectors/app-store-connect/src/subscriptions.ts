import { z } from 'zod';
import { appError } from '@daybreak/core';
import { ASC_BASE } from './index';

/**
 * Auto-renewable subscriptions in App Store Connect, grounded in Apple's
 * OpenAPI spec (v4.6). Reads build the current catalog; every write is an
 * "ensure": it looks first and only creates what is missing, so re-applying a
 * half-finished plan never duplicates anything.
 */

export interface AscHttp {
  get(url: string): Promise<unknown>;
  getOrNull(url: string): Promise<unknown>;
  post(path: string, doc: unknown): Promise<unknown>;
  patch(path: string, doc: unknown): Promise<unknown>;
  /** DELETE one resource; `notFound` when it was already gone. */
  delete?(path: string): Promise<{ notFound: boolean }>;
}

export const PERIODS = [
  'ONE_WEEK',
  'ONE_MONTH',
  'TWO_MONTHS',
  'THREE_MONTHS',
  'SIX_MONTHS',
  'ONE_YEAR',
] as const;
export type Period = (typeof PERIODS)[number];
export const OFFER_DURATIONS = [
  'THREE_DAYS',
  'ONE_WEEK',
  'TWO_WEEKS',
  'ONE_MONTH',
  'TWO_MONTHS',
  'THREE_MONTHS',
  'SIX_MONTHS',
  'ONE_YEAR',
] as const;
export type OfferDuration = (typeof OFFER_DURATIONS)[number];

export interface CatalogSubscription {
  id: string;
  name: string;
  productId: string;
  period: Period | null;
  state: string;
  level: number | null;
  /** Current US price, e.g. "9.99", or null when none is set. */
  usdPrice: string | null;
  introOffer: { mode: string; duration: string; periods: number } | null;
}

export interface CatalogGroup {
  id: string;
  referenceName: string;
  displayName: string | null;
  subscriptions: CatalogSubscription[];
}

const url = (path: string, params: Record<string, string | number> = {}) => {
  const q = Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${ASC_BASE}${path}${q ? `?${q}` : ''}`;
};

const Resource = z.object({
  type: z.string(),
  id: z.string(),
  attributes: z.record(z.string(), z.unknown()).optional(),
  relationships: z.record(z.string(), z.unknown()).optional(),
});
const Doc = z.object({
  data: z.union([Resource, z.array(Resource), z.null()]),
  included: z.array(Resource).optional(),
  links: z.object({ next: z.string().optional() }).optional(),
});
type Res = z.infer<typeof Resource>;

function parse(body: unknown): z.infer<typeof Doc> {
  const r = Doc.safeParse(body);
  if (!r.success)
    throw appError('STORE_REJECTED', 'App Store Connect sent an unexpected response.');
  return r.data;
}
const many = (d: z.infer<typeof Doc>): Res[] =>
  Array.isArray(d.data) ? d.data : d.data ? [d.data] : [];
const one = (d: z.infer<typeof Doc>): Res => {
  const r = many(d)[0];
  if (!r) throw appError('STORE_REJECTED', 'App Store Connect returned nothing.');
  return r;
};
const str = (r: Res, k: string) =>
  typeof r.attributes?.[k] === 'string' ? (r.attributes[k] as string) : null;
const num = (r: Res, k: string) =>
  typeof r.attributes?.[k] === 'number' ? (r.attributes[k] as number) : null;
const relIds = (r: Res, k: string): string[] => {
  const d = (r.relationships?.[k] as { data?: unknown } | undefined)?.data;
  return (Array.isArray(d) ? d : d ? [d] : []).map((x) => (x as { id: string }).id);
};

/** Follow `links.next` until the end (bounded). */
async function all(
  http: AscHttp,
  first: string,
  max = 50,
): Promise<{ data: Res[]; included: Res[] }> {
  const data: Res[] = [];
  const included: Res[] = [];
  let next: string | undefined = first;
  for (let i = 0; next && i < max; i++) {
    const d = parse(await http.get(next));
    data.push(...many(d));
    included.push(...(d.included ?? []));
    next = d.links?.next;
  }
  return { data, included };
}

// ── Read ──────────────────────────────────────────────────────────────

export async function readCatalog(http: AscHttp, ascAppId: string): Promise<CatalogGroup[]> {
  const { data, included } = await all(
    http,
    url(`/v1/apps/${encodeURIComponent(ascAppId)}/subscriptionGroups`, {
      include: 'subscriptions,subscriptionGroupLocalizations',
      'fields[subscriptions]': 'name,productId,subscriptionPeriod,state,groupLevel',
      limit: 50,
      'limit[subscriptions]': 50,
      'limit[subscriptionGroupLocalizations]': 50,
    }),
  );
  const byId = new Map(included.map((r) => [`${r.type}:${r.id}`, r]));
  const groups: CatalogGroup[] = [];
  for (const g of data) {
    const loc = relIds(g, 'subscriptionGroupLocalizations')
      .map((id) => byId.get(`subscriptionGroupLocalizations:${id}`))
      .find((l) => l && str(l, 'locale')?.startsWith('en'));
    const subs: CatalogSubscription[] = [];
    for (const id of relIds(g, 'subscriptions')) {
      const s = byId.get(`subscriptions:${id}`);
      if (!s) continue;
      subs.push({
        id: s.id,
        name: str(s, 'name') ?? '',
        productId: str(s, 'productId') ?? '',
        period: (str(s, 'subscriptionPeriod') as Period | null) ?? null,
        state: str(s, 'state') ?? 'UNKNOWN',
        level: num(s, 'groupLevel'),
        usdPrice: await currentUsdPrice(http, s.id),
        introOffer: await usIntroOffer(http, s.id),
      });
    }
    subs.sort((a, b) => (a.level ?? 99) - (b.level ?? 99));
    groups.push({
      id: g.id,
      referenceName: str(g, 'referenceName') ?? '',
      displayName: loc ? str(loc, 'name') : null,
      subscriptions: subs,
    });
  }
  return groups;
}

async function currentUsdPrice(http: AscHttp, subscriptionId: string): Promise<string | null> {
  const d = parse(
    await http.get(
      url(`/v1/subscriptions/${subscriptionId}/prices`, {
        'filter[territory]': 'USA',
        include: 'subscriptionPricePoint',
        'fields[subscriptionPricePoints]': 'customerPrice',
        limit: 20,
      }),
    ),
  );
  const today = new Date().toISOString().slice(0, 10);
  // The price in effect: the latest one whose start date is not in the future.
  const current = many(d)
    .filter((p) => !str(p, 'startDate') || (str(p, 'startDate') ?? '') <= today)
    .sort((a, b) => (str(b, 'startDate') ?? '').localeCompare(str(a, 'startDate') ?? ''))[0];
  if (!current) return null;
  const pointId = relIds(current, 'subscriptionPricePoint')[0];
  const point = d.included?.find((r) => r.id === pointId);
  return point ? str(point, 'customerPrice') : null;
}

async function usIntroOffer(http: AscHttp, subscriptionId: string) {
  const d = parse(
    await http.get(
      url(`/v1/subscriptions/${subscriptionId}/introductoryOffers`, {
        'filter[territory]': 'USA',
        limit: 5,
      }),
    ),
  );
  const o = many(d)[0];
  return o
    ? {
        mode: str(o, 'offerMode') ?? '',
        duration: str(o, 'duration') ?? '',
        periods: num(o, 'numberOfPeriods') ?? 1,
      }
    : null;
}

// ── Lookups ───────────────────────────────────────────────────────────

async function findGroup(
  http: AscHttp,
  ascAppId: string,
  referenceName: string,
): Promise<string | null> {
  const d = parse(
    await http.get(
      url(`/v1/apps/${encodeURIComponent(ascAppId)}/subscriptionGroups`, {
        'filter[referenceName]': referenceName,
        limit: 5,
      }),
    ),
  );
  return many(d).find((g) => str(g, 'referenceName') === referenceName)?.id ?? null;
}

async function findSubscription(
  http: AscHttp,
  ascAppId: string,
  productId: string,
): Promise<string | null> {
  for (const g of (
    await all(
      http,
      url(`/v1/apps/${encodeURIComponent(ascAppId)}/subscriptionGroups`, { limit: 50 }),
    )
  ).data) {
    const d = parse(
      await http.get(
        url(`/v1/subscriptionGroups/${g.id}/subscriptions`, {
          'filter[productId]': productId,
          limit: 5,
        }),
      ),
    );
    const s = many(d).find((x) => str(x, 'productId') === productId);
    if (s) return s.id;
  }
  return null;
}

export async function requireSubscription(
  http: AscHttp,
  ascAppId: string,
  productId: string,
): Promise<string> {
  const id = await findSubscription(http, ascAppId, productId);
  if (!id)
    throw appError(
      'NOT_FOUND',
      `Subscription ${productId} does not exist yet. Apply its create step first.`,
    );
  return id;
}

export const rel = (type: string, id: string) => ({ data: { type, id } });

// ── Ensure steps (the plan executors call these) ───────────────────────

export async function ensureGroup(
  http: AscHttp,
  ascAppId: string,
  input: { referenceName: string; displayName: string; locale: string },
): Promise<{ groupId: string; created: boolean }> {
  const existing = await findGroup(http, ascAppId, input.referenceName);
  if (existing) return { groupId: existing, created: false };
  const g = one(
    parse(
      await http.post('/v1/subscriptionGroups', {
        data: {
          type: 'subscriptionGroups',
          attributes: { referenceName: input.referenceName },
          relationships: { app: rel('apps', ascAppId) },
        },
      }),
    ),
  );
  await http.post('/v1/subscriptionGroupLocalizations', {
    data: {
      type: 'subscriptionGroupLocalizations',
      attributes: { name: input.displayName, locale: input.locale },
      relationships: { subscriptionGroup: rel('subscriptionGroups', g.id) },
    },
  });
  return { groupId: g.id, created: true };
}

export async function ensureSubscription(
  http: AscHttp,
  ascAppId: string,
  input: {
    groupReferenceName: string;
    productId: string;
    name: string;
    period: Period;
    level: number;
    familySharable: boolean;
    displayName: string;
    description: string;
    locale: string;
  },
): Promise<{ subscriptionId: string; created: boolean }> {
  const existing = await findSubscription(http, ascAppId, input.productId);
  if (existing) return { subscriptionId: existing, created: false };
  const groupId = await findGroup(http, ascAppId, input.groupReferenceName);
  if (!groupId)
    throw appError('NOT_FOUND', `Group "${input.groupReferenceName}" does not exist yet.`);
  const s = one(
    parse(
      await http.post('/v1/subscriptions', {
        data: {
          type: 'subscriptions',
          attributes: {
            name: input.name,
            productId: input.productId,
            subscriptionPeriod: input.period,
            groupLevel: input.level,
            familySharable: input.familySharable,
          },
          relationships: { group: rel('subscriptionGroups', groupId) },
        },
      }),
    ),
  );
  await http.post('/v1/subscriptionLocalizations', {
    data: {
      type: 'subscriptionLocalizations',
      attributes: { name: input.displayName, description: input.description, locale: input.locale },
      relationships: { subscription: rel('subscriptions', s.id) },
    },
  });
  return { subscriptionId: s.id, created: true };
}

async function allTerritories(http: AscHttp): Promise<string[]> {
  return (await all(http, url('/v1/territories', { limit: 200 }))).data.map((t) => t.id);
}

/** Make the subscription available in every territory (and new ones). */
export async function ensureAvailability(
  http: AscHttp,
  ascAppId: string,
  input: { productId: string },
): Promise<{ territories: number; created: boolean }> {
  const subscriptionId = await requireSubscription(http, ascAppId, input.productId);
  const existing = await http.getOrNull(
    url(`/v1/subscriptions/${subscriptionId}/subscriptionAvailability`, {
      include: 'availableTerritories',
      'limit[availableTerritories]': 50,
    }),
  );
  if (existing && many(parse(existing)).length) return { territories: -1, created: false };
  const territories = await allTerritories(http);
  await http.post('/v1/subscriptionAvailabilities', {
    data: {
      type: 'subscriptionAvailabilities',
      attributes: { availableInNewTerritories: true },
      relationships: {
        subscription: rel('subscriptions', subscriptionId),
        availableTerritories: { data: territories.map((id) => ({ type: 'territories', id })) },
      },
    },
  });
  return { territories: territories.length, created: true };
}

/** Apple's US price points for an existing subscription, e.g. ["0.99", …, "9.99", …]. */
export async function usdPricePoints(
  http: AscHttp,
  subscriptionId: string,
): Promise<{ id: string; price: string }[]> {
  return territoryPricePoints(http, subscriptionId, 'USA');
}

/** Apple's price points in one territory, in that territory's currency. */
export async function territoryPricePoints(
  http: AscHttp,
  subscriptionId: string,
  territory: string,
): Promise<{ id: string; price: string }[]> {
  const d = parse(
    await http.get(
      url(`/v1/subscriptions/${subscriptionId}/pricePoints`, {
        'filter[territory]': territory,
        'fields[subscriptionPricePoints]': 'customerPrice',
        limit: 8000,
      }),
    ),
  );
  return many(d).map((p) => ({ id: p.id, price: str(p, 'customerPrice') ?? '' }));
}

export const nearestPrices = (points: { price: string }[], target: string, n = 3) =>
  [...points]
    .sort(
      (a, b) =>
        Math.abs(Number(a.price) - Number(target)) - Math.abs(Number(b.price) - Number(target)),
    )
    .slice(0, n)
    .map((p) => p.price)
    .sort((a, b) => Number(a) - Number(b));

/**
 * Set the US price and Apple's equalized price in every other territory,
 * except territories the user priced by hand. Territories that already have
 * a price are left alone (never overwritten).
 */
/**
 * The price point for every territory for a US price: Apple's equalized
 * points, with hand-picked local prices checked and swapped in. Throws before
 * anything is written when a price isn't an Apple price point.
 */
export async function priceTargets(
  http: AscHttp,
  ascAppId: string,
  input: {
    productId: string;
    usdPrice: string;
    overrides?: { territory: string; price: string }[];
  },
): Promise<{ subscriptionId: string; targets: { pointId: string; territory: string }[] }> {
  const subscriptionId = await requireSubscription(http, ascAppId, input.productId);
  const points = await usdPricePoints(http, subscriptionId);
  const us = points.find((p) => Number(p.price) === Number(input.usdPrice));
  if (!us) {
    throw appError(
      'INVALID_INPUT',
      `$${input.usdPrice} is not an Apple price point. Nearest: ${nearestPrices(
        points,
        input.usdPrice,
      )
        .map((p) => `$${p}`)
        .join(', ')}.`,
    );
  }
  const eq = parse(
    await http.get(
      url(`/v1/subscriptionPricePoints/${us.id}/equalizations`, {
        include: 'territory',
        'fields[subscriptionPricePoints]': 'customerPrice,territory',
        limit: 8000,
      }),
    ),
  );
  const targets = [{ pointId: us.id, territory: 'USA' }].concat(
    many(eq)
      .map((p) => ({ pointId: p.id, territory: relIds(p, 'territory')[0] ?? '' }))
      .filter((t) => t.territory),
  );

  // Check every hand-picked price before writing anything.
  for (const o of input.overrides ?? []) {
    const local = await territoryPricePoints(http, subscriptionId, o.territory);
    const point = local.find((p) => Number(p.price) === Number(o.price));
    if (!point) {
      throw appError(
        'INVALID_INPUT',
        local.length
          ? `${o.price} is not an Apple price point in ${o.territory}. Nearest: ${nearestPrices(local, o.price).join(', ')}.`
          : `${o.territory} is not an App Store territory.`,
      );
    }
    const t = targets.find((x) => x.territory === o.territory);
    if (t) t.pointId = point.id;
    else targets.push({ pointId: point.id, territory: o.territory });
  }

  return { subscriptionId, targets };
}

export async function ensurePrice(
  http: AscHttp,
  ascAppId: string,
  input: {
    productId: string;
    usdPrice: string;
    overrides?: { territory: string; price: string }[];
  },
): Promise<{ created: number; skipped: number }> {
  const { subscriptionId, targets } = await priceTargets(http, ascAppId, input);
  const priced = new Set(
    (
      await all(
        http,
        url(`/v1/subscriptions/${subscriptionId}/prices`, {
          include: 'territory',
          'fields[subscriptionPrices]': 'territory',
          limit: 200,
        }),
      )
    ).data.flatMap((p) => relIds(p, 'territory')),
  );

  let created = 0;
  for (const t of targets) {
    if (priced.has(t.territory)) continue;
    await http.post('/v1/subscriptionPrices', {
      data: {
        type: 'subscriptionPrices',
        attributes: { preserveCurrentPrice: false },
        relationships: {
          subscription: rel('subscriptions', subscriptionId),
          territory: rel('territories', t.territory),
          subscriptionPricePoint: rel('subscriptionPricePoints', t.pointId),
        },
      },
    });
    created++;
  }
  return { created, skipped: targets.length - created };
}

/** A free trial (or other intro offer) in every territory that has a price. */
export async function ensureIntroOffer(
  http: AscHttp,
  ascAppId: string,
  input: { productId: string; duration: OfferDuration; periods: number },
): Promise<{ created: number; skipped: number }> {
  const subscriptionId = await requireSubscription(http, ascAppId, input.productId);
  const territories = new Set(
    (
      await all(
        http,
        url(`/v1/subscriptions/${subscriptionId}/prices`, {
          include: 'territory',
          'fields[subscriptionPrices]': 'territory',
          limit: 200,
        }),
      )
    ).data.flatMap((p) => relIds(p, 'territory')),
  );
  if (territories.size === 0)
    throw appError('INVALID_INPUT', 'Set a price before adding a free trial.');
  const has = new Set(
    (
      await all(
        http,
        url(`/v1/subscriptions/${subscriptionId}/introductoryOffers`, {
          include: 'territory',
          limit: 200,
        }),
      )
    ).data.flatMap((o) => relIds(o, 'territory')),
  );
  let created = 0;
  for (const territory of territories) {
    if (has.has(territory)) continue;
    await http.post('/v1/subscriptionIntroductoryOffers', {
      data: {
        type: 'subscriptionIntroductoryOffers',
        attributes: {
          offerMode: 'FREE_TRIAL',
          duration: input.duration,
          numberOfPeriods: input.periods,
        },
        relationships: {
          subscription: rel('subscriptions', subscriptionId),
          territory: rel('territories', territory),
        },
      },
    });
    created++;
  }
  return { created, skipped: territories.size - created };
}
