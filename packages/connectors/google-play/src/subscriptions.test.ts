import { describe, expect, it } from 'vitest';
import {
  activatePlayBasePlan,
  ensurePlaySubscription,
  ensurePlayTrial,
  fromMoney,
  readPlayCatalog,
  toMoney,
  type PlayHttp,
} from './subscriptions';

const PKG = 'com.example.app';

/** A small stateful stand-in for Play's monetization API. */
function fakePlay() {
  type Sub = {
    productId: string;
    listings: { languageCode: string; title: string }[];
    basePlans: {
      basePlanId: string;
      state: string;
      autoRenewingBasePlanType: { billingPeriodDuration: string };
      regionalConfigs: { regionCode: string; price: unknown }[];
      otherRegionsConfig?: unknown;
    }[];
  };
  const subs: Sub[] = [];
  const offers: {
    productId: string;
    basePlanId: string;
    offerId: string;
    state: string;
    body: unknown;
  }[] = [];
  const writes: { method: string; path: string; body: unknown }[] = [];

  const http: PlayHttp = {
    async get(u) {
      const path = new URL(u).pathname;
      let m: RegExpMatchArray | null;
      if (path.endsWith('/subscriptions')) return { subscriptions: subs };
      if ((m = path.match(/subscriptions\/([^/]+)\/basePlans\/-\/offers$/)))
        return { subscriptionOffers: offers.filter((o) => o.productId === m?.[1]) };
      throw new Error(`unexpected GET ${path}`);
    },
    async writeJson(method, u, _pkg, body) {
      const url = new URL(u);
      const path = decodeURIComponent(url.pathname);
      writes.push({ method, path, body });
      if (path.endsWith('/pricing:convertRegionPrices')) {
        return {
          ok: true,
          body: {
            convertedRegionPrices: {
              US: {
                regionCode: 'US',
                price: { currencyCode: 'USD', units: '4', nanos: 990000000 },
              },
              IN: { regionCode: 'IN', price: { currencyCode: 'INR', units: '420', nanos: 0 } },
              DE: {
                regionCode: 'DE',
                price: { currencyCode: 'EUR', units: '4', nanos: 990000000 },
              },
            },
            convertedOtherRegionsPrice: {
              usdPrice: { currencyCode: 'USD', units: '4', nanos: 990000000 },
              eurPrice: { currencyCode: 'EUR', units: '4', nanos: 990000000 },
            },
          },
        };
      }
      if (path.endsWith('/subscriptions')) {
        const sub = body as Sub;
        subs.push({
          ...sub,
          basePlans: sub.basePlans.map((b) => ({ ...b, state: 'DRAFT' })),
        });
        return { ok: true, body };
      }
      let m: RegExpMatchArray | null;
      if ((m = path.match(/subscriptions\/([^/]+)\/basePlans\/([^/:]+):activate$/))) {
        const b = subs
          .find((x) => x.productId === m?.[1])
          ?.basePlans.find((x) => x.basePlanId === m?.[2]);
        if (b) b.state = 'ACTIVE';
        return { ok: true, body: {} };
      }
      if ((m = path.match(/subscriptions\/([^/]+)\/basePlans\/([^/]+)\/offers$/))) {
        offers.push({
          productId: m[1] ?? '',
          basePlanId: m[2] ?? '',
          offerId: url.searchParams.get('offerId') ?? '',
          state: 'DRAFT',
          body,
        });
        return { ok: true, body };
      }
      if ((m = path.match(/offers\/([^/:]+):activate$/))) {
        const o = offers.find((x) => x.offerId === m?.[1]);
        if (o) o.state = 'ACTIVE';
        return { ok: true, body: {} };
      }
      throw new Error(`unexpected ${method} ${path}`);
    },
  };
  return { http, subs, offers, writes };
}

const input = {
  productId: 'com.example.pro.monthly',
  basePlanId: 'monthly',
  billingPeriod: 'P1M',
  languageCode: 'en-US',
  title: 'Pro',
  description: 'Every feature',
  usdPrice: '4.99',
  overrides: [{ region: 'IN', price: '199' }],
};

describe('Google Play subscriptions', () => {
  it('converts money both ways without floats', () => {
    expect(toMoney('4.99', 'USD')).toEqual({ currencyCode: 'USD', units: '4', nanos: 990000000 });
    expect(toMoney('199', 'INR')).toEqual({ currencyCode: 'INR', units: '199', nanos: 0 });
    expect(fromMoney({ currencyCode: 'USD', units: '29', nanos: 990000000 })).toBe('29.99');
  });

  it('creates a base plan priced from Google’s conversion, with hand-picked overrides', async () => {
    const play = fakePlay();
    expect(await ensurePlaySubscription(play.http, PKG, input)).toEqual({
      created: true,
      regions: 3,
    });
    const plan = play.subs[0]?.basePlans[0];
    expect(plan?.autoRenewingBasePlanType.billingPeriodDuration).toBe('P1M');
    expect(plan?.regionalConfigs.find((r) => r.regionCode === 'IN')?.price).toEqual({
      currencyCode: 'INR',
      units: '199',
      nanos: 0,
    });
    expect(plan?.otherRegionsConfig).toBeDefined();
    // Re-applying is a no-op.
    expect(await ensurePlaySubscription(play.http, PKG, input)).toEqual({
      created: false,
      regions: 0,
    });
  });

  it('refuses regions Google doesn’t sell in, before creating anything', async () => {
    const play = fakePlay();
    await expect(
      ensurePlaySubscription(play.http, PKG, {
        ...input,
        overrides: [{ region: 'KP', price: '1' }],
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(play.subs).toHaveLength(0);
  });

  it('never touches an existing subscription that lacks the base plan', async () => {
    const play = fakePlay();
    await ensurePlaySubscription(play.http, PKG, { ...input, basePlanId: 'yearly' });
    await expect(ensurePlaySubscription(play.http, PKG, input)).rejects.toMatchObject({
      code: 'STORE_REJECTED',
    });
  });

  it('activates the base plan and adds an active free trial once', async () => {
    const play = fakePlay();
    await ensurePlaySubscription(play.http, PKG, input);
    expect(await activatePlayBasePlan(play.http, PKG, input)).toEqual({ changed: true });
    expect(await activatePlayBasePlan(play.http, PKG, input)).toEqual({ changed: false });
    const trial = { ...input, offerId: 'free-trial', duration: 'P1W' };
    expect(await ensurePlayTrial(play.http, PKG, trial)).toEqual({
      created: true,
      activated: true,
    });
    expect(await ensurePlayTrial(play.http, PKG, trial)).toEqual({
      created: false,
      activated: false,
    });
    expect(play.offers).toHaveLength(1);
    expect(play.offers[0]?.body).toMatchObject({
      phases: [{ duration: 'P1W', recurrenceCount: 1 }],
      targeting: { acquisitionRule: { scope: { thisSubscription: {} } } },
    });

    const catalog = await readPlayCatalog(play.http, PKG);
    expect(catalog).toEqual([
      {
        productId: 'com.example.pro.monthly',
        title: 'Pro',
        basePlans: [
          {
            basePlanId: 'monthly',
            state: 'ACTIVE',
            billingPeriod: 'P1M',
            usdPrice: '4.99',
            offerIds: ['free-trial'],
          },
        ],
      },
    ]);
  });
});
