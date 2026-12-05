import { describe, expect, it } from 'vitest';
import { ensurePlayListingField, readPlayListings } from './listing';
import { changePlayPriceForNewSubscribers, type PlayHttp } from './subscriptions';

const PKG = 'com.example.app';
type Listing = {
  language: string;
  title: string;
  shortDescription: string;
  fullDescription: string;
};

function fakeListings(initial: Listing[]) {
  let live = structuredClone(initial);
  const open = new Map<string, Listing[]>();
  let seq = 0;
  const http: PlayHttp = {
    async get(u) {
      const m = new URL(u).pathname.match(/edits\/([^/]+)\/listings$/);
      const e = m?.[1] ? open.get(m[1]) : undefined;
      if (!e) throw new Error(`unexpected GET ${u}`);
      return { listings: e };
    },
    async writeJson(method, u, _pkg, body) {
      const path = decodeURIComponent(new URL(u).pathname);
      let m: RegExpMatchArray | null;
      if (method === 'POST' && path.endsWith('/edits')) {
        const id = `e${++seq}`;
        open.set(id, structuredClone(live));
        return { ok: true, body: { id } };
      }
      if (method === 'PATCH' && (m = path.match(/edits\/([^/]+)\/listings\/(.+)$/))) {
        const e = open.get(m[1] ?? '') ?? [];
        const l = e.find((x) => x.language === m?.[2]);
        if (l) Object.assign(l, body);
        return { ok: true, body };
      }
      if (method === 'POST' && (m = path.match(/edits\/([^/:]+):commit$/))) {
        live = open.get(m[1] ?? '') ?? live;
        open.delete(m[1] ?? '');
        return { ok: true, body: {} };
      }
      if (method === 'DELETE' && (m = path.match(/edits\/([^/]+)$/))) {
        open.delete(m[1] ?? '');
        return { ok: true, body: null };
      }
      throw new Error(`unexpected ${method} ${path}`);
    },
  };
  return { http, live: () => live, open };
}

const en: Listing = {
  language: 'en-US',
  title: 'Fernly',
  shortDescription: 'Plant care',
  fullDescription: 'Water on time.',
};

describe('Google Play listings', () => {
  it('reads every language and changes one field once', async () => {
    const play = fakeListings([en]);
    expect(await readPlayListings(play.http, PKG)).toEqual([en]);
    const input = {
      language: 'en-US',
      field: 'shortDescription' as const,
      before: 'Plant care',
      after: 'Plant care with a light meter',
    };
    expect(await ensurePlayListingField(play.http, PKG, input)).toEqual({ changed: true });
    expect(play.live()[0]?.shortDescription).toBe('Plant care with a light meter');
    expect(await ensurePlayListingField(play.http, PKG, input)).toEqual({ changed: false });
    expect(play.open.size).toBe(0);
  });

  it('refuses stale or too-long text and discards the edit', async () => {
    const play = fakeListings([en]);
    await expect(
      ensurePlayListingField(play.http, PKG, {
        language: 'en-US',
        field: 'title',
        before: 'Old name',
        after: 'New',
      }),
    ).rejects.toMatchObject({ code: 'STORE_REJECTED' });
    await expect(
      ensurePlayListingField(play.http, PKG, {
        language: 'en-US',
        field: 'title',
        before: 'Fernly',
        after: 'x'.repeat(31),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(play.open.size).toBe(0);
    expect(play.live()).toEqual([en]);
  });
});

describe('Google Play price change for new subscribers', () => {
  it('reprices every region from Google’s conversion and keeps other fields intact', async () => {
    const sub = {
      productId: 'pro.monthly',
      listings: [{ languageCode: 'en-US', title: 'Pro' }],
      basePlans: [
        {
          basePlanId: 'monthly',
          state: 'ACTIVE',
          offerTags: [{ tag: 'keep-me' }],
          autoRenewingBasePlanType: { billingPeriodDuration: 'P1M', gracePeriodDuration: 'P7D' },
          regionalConfigs: [
            {
              regionCode: 'US',
              newSubscriberAvailability: true,
              price: { currencyCode: 'USD', units: '4', nanos: 990000000 },
            },
            {
              regionCode: 'DE',
              newSubscriberAvailability: true,
              price: { currencyCode: 'EUR', units: '4', nanos: 990000000 },
            },
          ],
          otherRegionsConfig: { newSubscriberAvailability: true },
        },
      ],
    };
    let patched: { url: string; body: typeof sub } | null = null;
    const http: PlayHttp = {
      async get() {
        return patched?.body ?? sub;
      },
      async writeJson(method, u, _pkg, body) {
        if (u.endsWith(':convertRegionPrices'))
          return {
            ok: true,
            body: {
              convertedRegionPrices: {
                US: {
                  regionCode: 'US',
                  price: { currencyCode: 'USD', units: '5', nanos: 990000000 },
                },
                DE: {
                  regionCode: 'DE',
                  price: { currencyCode: 'EUR', units: '5', nanos: 990000000 },
                },
              },
              convertedOtherRegionsPrice: {
                usdPrice: { currencyCode: 'USD', units: '5', nanos: 990000000 },
                eurPrice: { currencyCode: 'EUR', units: '5', nanos: 990000000 },
              },
            },
          };
        if (method === 'PATCH') {
          patched = { url: u, body: body as typeof sub };
          return { ok: true, body };
        }
        throw new Error(`unexpected ${method} ${u}`);
      },
    };
    const input = { productId: 'pro.monthly', basePlanId: 'monthly', usdPrice: '5.99' };
    expect(await changePlayPriceForNewSubscribers(http, PKG, input)).toEqual({
      changed: true,
      regions: 2,
    });
    const p = patched as unknown as { url: string; body: typeof sub };
    expect(p.url).toContain('updateMask=basePlans');
    const plan = p.body.basePlans[0];
    expect(plan?.regionalConfigs.map((r) => r.price.units)).toEqual(['5', '5']);
    expect(plan?.offerTags).toEqual([{ tag: 'keep-me' }]);
    expect(plan?.autoRenewingBasePlanType.gracePeriodDuration).toBe('P7D');
    expect(plan?.otherRegionsConfig).toMatchObject({
      newSubscriberAvailability: true,
      usdPrice: { units: '5' },
    });
    // Already at the new price: nothing to do.
    expect(await changePlayPriceForNewSubscribers(http, PKG, input)).toEqual({
      changed: false,
      regions: 0,
    });
  });
});
