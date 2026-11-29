import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRevenueCatClient, RC_BASE, RevenueCatKeySchema } from './index';

const KEY = 'sk_test_0123456789abcdef';
const server = setupServer(
  http.get(`${RC_BASE}/projects`, ({ request }) =>
    request.headers.get('authorization') === `Bearer ${KEY}`
      ? HttpResponse.json({
          object: 'list',
          items: [{ object: 'project', id: 'proj1', name: 'EatWise', created_at: 1 }],
          next_page: null,
        })
      : HttpResponse.json({ type: 'authentication_error' }, { status: 401 }),
  ),
  http.get(`${RC_BASE}/projects/proj1/apps`, () =>
    HttpResponse.json({
      items: [
        {
          id: 'app1',
          name: 'EatWise iOS',
          type: 'app_store',
          app_store: { bundle_id: 'com.eats.eatwise' },
        },
        {
          id: 'app2',
          name: 'EatWise Android',
          type: 'play_store',
          play_store: { package_name: 'com.eats.eatwise' },
        },
      ],
      next_page: null,
    }),
  ),
  http.get(`${RC_BASE}/projects/proj1/metrics/overview`, ({ request }) =>
    HttpResponse.json({
      object: 'overview_metrics',
      currency: new URL(request.url).searchParams.get('currency'),
      metrics: [
        {
          object: 'overview_metric',
          id: 'mrr',
          name: 'MRR',
          unit: '$',
          period: 'P28D',
          value: 412.5,
          last_updated_at: 1700,
        },
        {
          object: 'overview_metric',
          id: 'active_trials',
          name: 'Active Trials',
          unit: '#',
          period: 'P0D',
          value: 9,
        },
      ],
    }),
  ),
  http.get(`${RC_BASE}/projects/broken/apps`, () => HttpResponse.json({ nope: true })),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('RevenueCat connector', () => {
  it('accepts only secret keys', () => {
    expect(RevenueCatKeySchema.safeParse(KEY).success).toBe(true);
    expect(RevenueCatKeySchema.safeParse('appl_publicKey12345').success).toBe(false);
  });

  it('reads the project, its apps and overview metrics', async () => {
    const rc = createRevenueCatClient(KEY);
    expect(await rc.listProjects()).toEqual([{ id: 'proj1', name: 'EatWise' }]);
    expect(await rc.listApps('proj1')).toEqual([
      {
        id: 'app1',
        name: 'EatWise iOS',
        store: 'app_store',
        bundleId: 'com.eats.eatwise',
        packageName: null,
      },
      {
        id: 'app2',
        name: 'EatWise Android',
        store: 'play_store',
        bundleId: null,
        packageName: 'com.eats.eatwise',
      },
    ]);
    const m = await rc.overview('proj1');
    expect(m.map((x) => [x.id, x.value, x.unit])).toEqual([
      ['mrr', 412.5, '$'],
      ['active_trials', 9, '#'],
    ]);
  });

  it('maps a rejected key and odd responses to safe errors without the key', async () => {
    const bad = createRevenueCatClient('sk_wrong_0123456789');
    await expect(bad.listProjects()).rejects.toMatchObject({ code: 'AUTH_EXPIRED' });
    const err = await createRevenueCatClient(KEY)
      .listApps('broken')
      .catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'STORE_REJECTED' });
    expect(JSON.stringify(err)).not.toContain(KEY);
  });
});
