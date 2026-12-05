import { describe, expect, it } from 'vitest';
import { readBetaFeedback } from './beta-feedback';
import { changePriceForNewSubscribers } from './price-change';
import type { AscHttp } from './subscriptions';

describe('TestFlight feedback', () => {
  it('merges screenshot and crash feedback newest first, without tester identity', async () => {
    const urls: string[] = [];
    const sub = (id: string, createdDate: string, comment: string) => ({
      type: 'x',
      id,
      attributes: {
        createdDate,
        comment,
        deviceModel: 'iPhone16,2',
        osVersion: '18.2',
        locale: 'en-US',
        email: 'tester@example.com',
      },
      relationships: { build: { data: { type: 'builds', id: 'b1' } } },
    });
    const http: AscHttp = {
      async get(u) {
        urls.push(u);
        const crash = u.includes('betaFeedbackCrashSubmissions');
        return {
          data: [
            crash
              ? sub('c1', '2026-12-04T10:00:00Z', 'Crashed on sync')
              : sub('s1', '2026-12-03T09:00:00Z', 'Button cut off'),
          ],
          included: [{ type: 'builds', id: 'b1', attributes: { version: '412' } }],
        };
      },
      getOrNull: async () => null,
      post: async () => ({}),
      patch: async () => ({}),
    };
    const items = await readBetaFeedback(http, 'app1', 10);
    expect(items).toEqual([
      {
        id: 'c1',
        kind: 'crash',
        createdAt: '2026-12-04T10:00:00Z',
        comment: 'Crashed on sync',
        build: '412',
        device: 'iPhone16,2',
        os: '18.2',
        locale: 'en-US',
      },
      expect.objectContaining({ id: 's1', kind: 'screenshot', comment: 'Button cut off' }),
    ]);
    expect(JSON.stringify(items)).not.toContain('tester@example.com');
    expect(urls.every((u) => !u.includes('email'))).toBe(true);
  });
});

describe('price changes for new subscribers', () => {
  /** One subscription; USA and GBR price points, with what's already priced. */
  function fake(existing: { territory: string; point: string; startDate: string | null }[]) {
    const posts: { attributes: Record<string, unknown>; territory: string; point: string }[] = [];
    const http: AscHttp = {
      async get(u) {
        const p = new URL(u).pathname;
        if (p.endsWith('/subscriptionGroups'))
          return {
            data: [{ type: 'subscriptionGroups', id: 'g1', attributes: { referenceName: 'Pro' } }],
          };
        if (p.endsWith('/g1/subscriptions'))
          return {
            data: [{ type: 'subscriptions', id: 's1', attributes: { productId: 'pro.monthly' } }],
          };
        if (p.endsWith('/s1/pricePoints'))
          return {
            data: ['4.99', '5.99'].map((v) => ({
              type: 'subscriptionPricePoints',
              id: `pp-USA-${v}`,
              attributes: { customerPrice: v },
            })),
          };
        if (p.includes('/equalizations'))
          return {
            data: [
              {
                type: 'subscriptionPricePoints',
                id: `pp-GBR-${p.split('-').pop()?.split('/')[0]}`,
                relationships: { territory: { data: { type: 'territories', id: 'GBR' } } },
              },
            ],
          };
        if (p.endsWith('/s1/prices'))
          return {
            data: existing.map((e, i) => ({
              type: 'subscriptionPrices',
              id: `p${i}`,
              attributes: { startDate: e.startDate },
              relationships: {
                territory: { data: { type: 'territories', id: e.territory } },
                subscriptionPricePoint: { data: { type: 'subscriptionPricePoints', id: e.point } },
              },
            })),
          };
        throw new Error(`unexpected GET ${p}`);
      },
      getOrNull: async () => null,
      async post(_path, doc) {
        const d = (
          doc as {
            data: {
              attributes: Record<string, unknown>;
              relationships: Record<string, { data: { id: string } }>;
            };
          }
        ).data;
        posts.push({
          attributes: d.attributes,
          territory: d.relationships.territory?.data.id ?? '',
          point: d.relationships.subscriptionPricePoint?.data.id ?? '',
        });
        return { data: { type: 'subscriptionPrices', id: 'new' } };
      },
      patch: async () => ({}),
    };
    return { http, posts };
  }

  it('schedules the new price in every territory and keeps current subscribers on theirs', async () => {
    const { http, posts } = fake([
      { territory: 'USA', point: 'pp-USA-4.99', startDate: null },
      { territory: 'GBR', point: 'pp-GBR-4.99', startDate: null },
    ]);
    expect(
      await changePriceForNewSubscribers(http, 'app1', {
        productId: 'pro.monthly',
        usdPrice: '5.99',
        startDate: '2026-12-20',
      }),
    ).toEqual({ created: 2, skipped: 0 });
    expect(posts).toEqual([
      {
        attributes: { preserveCurrentPrice: true, startDate: '2026-12-20' },
        territory: 'USA',
        point: 'pp-USA-5.99',
      },
      {
        attributes: { preserveCurrentPrice: true, startDate: '2026-12-20' },
        territory: 'GBR',
        point: 'pp-GBR-5.99',
      },
    ]);
  });

  it('skips territories already scheduled for that date, and rejects non-price-points', async () => {
    const { http, posts } = fake([
      { territory: 'USA', point: 'pp-USA-5.99', startDate: '2026-12-20' },
      { territory: 'GBR', point: 'pp-GBR-4.99', startDate: null },
    ]);
    expect(
      await changePriceForNewSubscribers(http, 'app1', {
        productId: 'pro.monthly',
        usdPrice: '5.99',
        startDate: '2026-12-20',
      }),
    ).toEqual({ created: 1, skipped: 1 });
    expect(posts.map((p) => p.territory)).toEqual(['GBR']);
    await expect(
      changePriceForNewSubscribers(http, 'app1', {
        productId: 'pro.monthly',
        usdPrice: '5.49',
        startDate: null,
      }),
    ).rejects.toThrow(/not an Apple price point/);
  });
});
