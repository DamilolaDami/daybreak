import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRevenueCatClient, RC_BASE } from './index';

const KEY = 'sk_test_0123456789abcdef';
const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 1000;
let seen: URL | null = null;
const server = setupServer(
  http.get(`${RC_BASE}/projects/proj1/charts/trial_conversion_rate`, ({ request }) => {
    seen = new URL(request.url);
    return HttpResponse.json({
      display_name: 'Trial Conversion Rate',
      yaxis_currency: null,
      measures: [{ display_name: 'Conversion rate', unit: '%' }, { display_name: 'Trials' }],
      values: [
        { cohort: day('2026-11-23'), measure: 0, value: 41.5, incomplete: false },
        { cohort: day('2026-11-23'), measure: 1, value: 120 },
        { cohort: day('2026-11-30'), measure: 0, value: 12.1, incomplete: true },
      ],
    });
  }),
  http.get(`${RC_BASE}/projects/proj1/charts/mrr`, () =>
    HttpResponse.json({
      display_name: 'MRR',
      yaxis_currency: 'USD',
      measures: [{ display_name: 'MRR', unit: '$' }],
      values: [[day('2026-11-30'), 1284.5]],
    }),
  ),
  http.get(`${RC_BASE}/projects/proj1/charts/churn`, () => HttpResponse.json({ values: 'nope' })),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('RevenueCat charts', () => {
  it('groups measures by period, keeps incomplete periods marked, and sends the range', async () => {
    const c = await createRevenueCatClient(KEY).chart('proj1', 'trial_conversion_rate', {
      startDate: '2026-11-01',
      endDate: '2026-12-05',
      resolution: 'week',
    });
    expect(seen?.searchParams.get('start_date')).toBe('2026-11-01');
    expect(seen?.searchParams.get('resolution')).toBe('week');
    expect(c).toMatchObject({ title: 'Trial Conversion Rate', unit: '%', resolution: 'week' });
    expect(c.points).toEqual([
      {
        date: '2026-11-23',
        values: { 'Conversion rate': 41.5, Trials: 120 },
        incomplete: false,
      },
      { date: '2026-11-30', values: { 'Conversion rate': 12.1 }, incomplete: true },
    ]);
  });

  it('accepts array-shaped values and rejects anything else', async () => {
    const rc = createRevenueCatClient(KEY);
    const mrr = await rc.chart('proj1', 'mrr', {
      startDate: '2026-11-01',
      endDate: '2026-12-05',
      resolution: 'day',
    });
    expect(mrr).toMatchObject({
      currency: 'USD',
      points: [{ date: '2026-11-30', values: { MRR: 1284.5 } }],
    });
    await expect(
      rc.chart('proj1', 'churn', {
        startDate: '2026-11-01',
        endDate: '2026-12-05',
        resolution: 'day',
      }),
    ).rejects.toMatchObject({ code: 'STORE_REJECTED' });
  });
});
