import { describe, expect, it } from 'vitest';
import {
  ensureAvailability,
  ensureGroup,
  ensureIntroOffer,
  ensurePrice,
  ensureSubscription,
  readCatalog,
  type AscHttp,
} from './subscriptions';

/** A tiny stateful stand-in for the App Store Connect API (JSON:API shapes). */
function fakeAsc() {
  let seq = 0;
  const id = (p: string) => `${p}${++seq}`;
  type R = {
    type: string;
    id: string;
    attributes: Record<string, unknown>;
    relationships: Record<string, { data: unknown }>;
  };
  const db: R[] = [];
  const posts: { path: string; doc: { data: R } }[] = [];
  const territories = ['USA', 'GBR', 'DEU'];
  // US price points for any subscription, plus their equalizations.
  const points = ['4.99', '9.99', '14.99'].map((p) => ({
    type: 'subscriptionPricePoints',
    id: `pp-USA-${p}`,
    attributes: { customerPrice: p },
    relationships: {},
  }));
  const of = (type: string) => db.filter((r) => r.type === type);
  const relId = (r: R, k: string) => (r.relationships[k]?.data as { id: string } | undefined)?.id;
  const doc = (data: unknown, included: unknown[] = []) => ({ data, included, links: {} });

  const http: AscHttp = {
    async get(u) {
      const url = new URL(u);
      const p = url.pathname;
      const q = (k: string) => url.searchParams.get(k);
      let m: RegExpMatchArray | null;
      if ((m = p.match(/^\/v1\/apps\/(.+)\/subscriptionGroups$/))) {
        const groups = of('subscriptionGroups').filter(
          (g) =>
            relId(g, 'app') === m?.[1] &&
            (!q('filter[referenceName]') ||
              g.attributes.referenceName === q('filter[referenceName]')),
        );
        const withRels = groups.map((g) => ({
          ...g,
          relationships: {
            subscriptions: {
              data: of('subscriptions')
                .filter((s) => relId(s, 'group') === g.id)
                .map((s) => ({ type: 'subscriptions', id: s.id })),
            },
            subscriptionGroupLocalizations: {
              data: of('subscriptionGroupLocalizations')
                .filter((l) => relId(l, 'subscriptionGroup') === g.id)
                .map((l) => ({ type: l.type, id: l.id })),
            },
          },
        }));
        return doc(withRels, [...of('subscriptions'), ...of('subscriptionGroupLocalizations')]);
      }
      if ((m = p.match(/^\/v1\/subscriptionGroups\/(.+)\/subscriptions$/))) {
        return doc(
          of('subscriptions').filter(
            (s) =>
              relId(s, 'group') === m?.[1] && s.attributes.productId === q('filter[productId]'),
          ),
        );
      }
      if ((m = p.match(/^\/v1\/subscriptions\/(.+)\/pricePoints$/))) {
        const t = q('filter[territory]') ?? 'USA';
        if (!territories.includes(t)) return doc([]);
        return doc(points.map((x) => ({ ...x, id: x.id.replace('USA', t) })));
      }
      if ((m = p.match(/^\/v1\/subscriptionPricePoints\/pp-USA-(.+)\/equalizations$/))) {
        return doc(
          territories
            .filter((t) => t !== 'USA')
            .map((t) => ({
              type: 'subscriptionPricePoints',
              id: `pp-${t}-${m?.[1]}`,
              attributes: {},
              relationships: { territory: { data: { type: 'territories', id: t } } },
            })),
        );
      }
      if ((m = p.match(/^\/v1\/subscriptions\/(.+)\/prices$/))) {
        const prices = of('subscriptionPrices').filter(
          (x) =>
            relId(x, 'subscription') === m?.[1] &&
            (!q('filter[territory]') || relId(x, 'territory') === q('filter[territory]')),
        );
        const inc = prices.map((x) => ({
          type: 'subscriptionPricePoints',
          id: relId(x, 'subscriptionPricePoint'),
          attributes: {
            customerPrice: String(relId(x, 'subscriptionPricePoint')).split('-').pop(),
          },
        }));
        return doc(prices, inc);
      }
      if ((m = p.match(/^\/v1\/subscriptions\/(.+)\/introductoryOffers$/))) {
        return doc(
          of('subscriptionIntroductoryOffers').filter(
            (x) =>
              relId(x, 'subscription') === m?.[1] &&
              (!q('filter[territory]') || relId(x, 'territory') === q('filter[territory]')),
          ),
        );
      }
      if (p === '/v1/territories')
        return doc(territories.map((t) => ({ type: 'territories', id: t, attributes: {} })));
      throw new Error(`unexpected GET ${p}`);
    },
    async getOrNull(u) {
      const m = new URL(u).pathname.match(/^\/v1\/subscriptions\/(.+)\/subscriptionAvailability$/);
      const a = of('subscriptionAvailabilities').find((x) => relId(x, 'subscription') === m?.[1]);
      return a ? doc(a) : null;
    },
    async patch() {
      throw new Error('unexpected PATCH');
    },
    async post(path, d) {
      const body = d as { data: R };
      posts.push({ path, doc: body });
      const r = {
        ...body.data,
        id: id(body.data.type),
        relationships: body.data.relationships ?? {},
        attributes: body.data.attributes ?? {},
      };
      db.push(r);
      return doc(r);
    },
  };
  return { http, posts, db, of };
}

const SUB = {
  groupReferenceName: 'Pro',
  productId: 'com.x.pro.monthly',
  name: 'Pro Monthly',
  period: 'ONE_MONTH' as const,
  level: 1,
  familySharable: false,
  displayName: 'Pro',
  description: 'All features',
  locale: 'en-US',
};

describe('App Store subscriptions', () => {
  it('creates a group, subscription, availability, prices and a free trial, all idempotent', async () => {
    const asc = fakeAsc();
    const { http } = asc;

    expect(
      await ensureGroup(http, 'app1', {
        referenceName: 'Pro',
        displayName: 'Lunomeal Pro',
        locale: 'en-US',
      }),
    ).toMatchObject({ created: true });
    expect(
      await ensureGroup(http, 'app1', {
        referenceName: 'Pro',
        displayName: 'Lunomeal Pro',
        locale: 'en-US',
      }),
    ).toMatchObject({ created: false });

    expect(await ensureSubscription(http, 'app1', SUB)).toMatchObject({ created: true });
    expect(await ensureSubscription(http, 'app1', SUB)).toMatchObject({ created: false });
    const subPost = asc.posts.find((p) => p.path === '/v1/subscriptions');
    expect(subPost?.doc.data.attributes).toEqual({
      name: 'Pro Monthly',
      productId: 'com.x.pro.monthly',
      subscriptionPeriod: 'ONE_MONTH',
      groupLevel: 1,
      familySharable: false,
    });

    expect(await ensureAvailability(http, 'app1', { productId: SUB.productId })).toEqual({
      territories: 3,
      created: true,
    });
    expect(await ensureAvailability(http, 'app1', { productId: SUB.productId })).toMatchObject({
      created: false,
    });

    await expect(
      ensurePrice(http, 'app1', { productId: SUB.productId, usdPrice: '9.49' }),
    ).rejects.toThrow('$9.49 is not an Apple price point. Nearest: $4.99, $9.99, $14.99.');
    expect(await ensurePrice(http, 'app1', { productId: SUB.productId, usdPrice: '9.99' })).toEqual(
      { created: 3, skipped: 0 },
    );
    expect(await ensurePrice(http, 'app1', { productId: SUB.productId, usdPrice: '9.99' })).toEqual(
      { created: 0, skipped: 3 },
    );
    expect(
      asc
        .of('subscriptionPrices')
        .map((p) => (p.relationships.subscriptionPricePoint?.data as { id: string }).id),
    ).toEqual(['pp-USA-9.99', 'pp-GBR-9.99', 'pp-DEU-9.99']);

    expect(
      await ensureIntroOffer(http, 'app1', {
        productId: SUB.productId,
        duration: 'ONE_WEEK',
        periods: 1,
      }),
    ).toEqual({ created: 3, skipped: 0 });
    expect(
      await ensureIntroOffer(http, 'app1', {
        productId: SUB.productId,
        duration: 'ONE_WEEK',
        periods: 1,
      }),
    ).toEqual({ created: 0, skipped: 3 });

    const [group] = await readCatalog(http, 'app1');
    expect(group).toMatchObject({ referenceName: 'Pro', displayName: 'Lunomeal Pro' });
    expect(group?.subscriptions[0]).toMatchObject({
      productId: 'com.x.pro.monthly',
      period: 'ONE_MONTH',
      usdPrice: '9.99',
      introOffer: { mode: 'FREE_TRIAL', duration: 'ONE_WEEK', periods: 1 },
    });
  });

  it('refuses price and trial steps before the subscription exists', async () => {
    const { http } = fakeAsc();
    await expect(
      ensurePrice(http, 'app1', { productId: 'nope', usdPrice: '9.99' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(ensureSubscription(http, 'app1', SUB)).rejects.toThrow(
      'Group "Pro" does not exist yet.',
    );
  });

  it('uses hand-picked territory prices instead of equalized ones, checked before writing', async () => {
    const asc = fakeAsc();
    const http = asc.http;
    await ensureGroup(http, 'app1', {
      referenceName: 'Pro',
      displayName: 'Lunomeal Pro',
      locale: 'en-US',
    });
    await ensureSubscription(http, 'app1', SUB);
    await expect(
      ensurePrice(http, 'app1', {
        productId: SUB.productId,
        usdPrice: '9.99',
        overrides: [{ territory: 'GBR', price: '5.49' }],
      }),
    ).rejects.toThrow('5.49 is not an Apple price point in GBR. Nearest: 4.99, 9.99, 14.99.');
    expect(asc.of('subscriptionPrices')).toHaveLength(0);
    await ensurePrice(http, 'app1', {
      productId: SUB.productId,
      usdPrice: '9.99',
      overrides: [{ territory: 'GBR', price: '4.99' }],
    });
    expect(
      asc
        .of('subscriptionPrices')
        .map((p) => (p.relationships.subscriptionPricePoint?.data as { id: string }).id),
    ).toEqual(['pp-USA-9.99', 'pp-GBR-4.99', 'pp-DEU-9.99']);
  });
});
