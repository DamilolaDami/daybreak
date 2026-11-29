import { expect, it, vi } from 'vitest';
import { ReleaseImpactInputSchema, SalesMetricsSchema, type SalesDay } from '@daybreak/contracts';
import { makeReleaseImpact, type ReleaseImpactSource } from './release-impact';

const input = ReleaseImpactInputSchema.parse({
  appId: '11111111-1111-4111-8111-111111111111',
  releasedOn: '2026-11-08',
  changes: ['screenshots', 'pricing'],
});
const emptyReviews = { count: 0, lowRated: 0, ratingTotal: 0, samples: [] };
function fixture() {
  const days: SalesDay[] = Array.from({ length: 14 }, (_, i) => ({
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    status: 'available',
    metrics: SalesMetricsSchema.parse({
      firstTimeDownloads: i < 7 ? 10 : 7,
      redownloads: 0,
      updates: i < 7 ? 1 : 10,
      appRefundUnits: 0,
      inAppPurchaseUnits: 0,
      otherUnits: 0,
      proceeds: [
        { currency: 'USD', micros: i < 7 ? 1_000_000 : 2_000_000 },
        { currency: 'EUR', micros: i < 7 ? 2_000_000 : 1_000_000 },
      ],
      customerSales: [],
      matchedRows: 1,
      unquantifiedAdjustmentRows: 0,
      moneyTotalsComplete: true,
    }),
  }));
  const source: ReleaseImpactSource = {
    appName: 'Example',
    setup: 'ready',
    days,
    beforeReviews: { ...emptyReviews },
    afterReviews: { ...emptyReviews },
    lastSyncedAt: 1,
    lastError: null,
  };
  const load = vi.fn(async () => source);
  return {
    source,
    load,
    run: makeReleaseImpact({ load, now: () => Date.parse('2026-11-29T12:00:00Z') }),
  };
}
it('compares equal whole-week windows and separates acquisition, updates and currencies', async () => {
  const { run, load } = fixture();
  const report = await run(input);
  expect(load).toHaveBeenCalledWith(input, '2026-11-01', '2026-11-14');
  expect(report.before).toMatchObject({ from: '2026-11-01', to: '2026-11-07' });
  expect(report.after).toMatchObject({ from: '2026-11-08', to: '2026-11-14' });
  expect(report.status).toBe('ready');
  expect(report.downloads).toEqual({
    before: 70,
    after: 49,
    change: -21,
    percentBasisPoints: -3000,
  });
  expect(report.updates).toMatchObject({ before: 7, after: 70, change: 63 });
  expect(report.proceeds).toEqual([
    {
      currency: 'EUR',
      before: 14_000_000,
      after: 7_000_000,
      change: -7_000_000,
      percentBasisPoints: -5000,
    },
    {
      currency: 'USD',
      before: 7_000_000,
      after: 14_000_000,
      change: 7_000_000,
      percentBasisPoints: 10000,
    },
  ]);
  expect(report.hypotheses.map((h) => h.factor)).toEqual(['screenshots', 'pricing']);
  expect(report.limitations.join(' ')).toContain('not proof');
  expect(report.limitations.join(' ')).toContain('fewer than 100');
});
it.each(['missing', 'unavailable'] as const)(
  'withholds all comparisons when a daily report is %s',
  async (status) => {
    const { source, run } = fixture();
    source.days[0] = { date: '2026-11-01', status, metrics: null };
    const report = await run(input);
    expect(report.status).toBe('incomplete');
    expect(report.before.totals.daysAvailable).toBe(6);
    expect(report.before.totals.firstTimeDownloads).toBe(60);
    expect(report.downloads.change).toBeNull();
    expect(report.downloads.percentBasisPoints).toBeNull();
    expect(report.proceeds.every((p) => p.change === null)).toBe(true);
  },
);
it('recognizes available zero days while withholding percentages for a zero baseline', async () => {
  const { source, run } = fixture();
  for (const day of source.days.slice(0, 7)) if (day.metrics) day.metrics.firstTimeDownloads = 0;
  const report = await run(input);
  expect(report.status).toBe('ready');
  expect(report.downloads).toEqual({ before: 0, after: 49, change: 49, percentBasisPoints: null });
});
it('withholds only monetary comparisons when adjustments are unquantified', async () => {
  const { source, run } = fixture();
  const day = source.days[0];
  if (!day?.metrics) throw new Error('Expected metrics');
  day.metrics.moneyTotalsComplete = false;
  const report = await run(input);
  expect(report.downloads.change).toBe(-21);
  expect(report.proceeds.every((p) => p.change === null)).toBe(true);
  expect(report.limitations.join(' ')).toContain('adjustments');
});
it('does not count today or future rows as closed reports', async () => {
  const { source, load } = fixture();
  const run = makeReleaseImpact({ load, now: () => Date.parse('2026-11-12T20:00:00Z') });
  expect(source.days).toHaveLength(14);
  const report = await run(input);
  expect(report.status).toBe('waiting');
  expect(report.after.totals.daysAvailable).toBe(4);
  expect(report.downloads.change).toBeNull();
});
it('does not invent Google Play revenue, refunds or updates', async () => {
  const { run } = fixture();
  const report = await run({ ...input, store: 'google_play' });
  expect(report.proceeds).toEqual([]);
  expect(report.updates).toBeNull();
  expect(report.refunds).toBeNull();
  expect(report.findings[0]).toContain('installs');
});
it('rejects future dates before loading and exposes incomplete setup', async () => {
  const { run, load, source } = fixture();
  await expect(run({ ...input, releasedOn: '2026-11-30' })).rejects.toMatchObject({
    code: 'INVALID_INPUT',
  });
  expect(load).not.toHaveBeenCalled();
  source.setup = 'needs_vendor';
  const report = await run(input);
  expect(report.status).toBe('needs_setup');
  expect(report.downloads.change).toBeNull();
});
it('rejects unsafe totals instead of rounding money or counts', async () => {
  const { source, run } = fixture();
  for (const day of source.days)
    if (day.metrics) day.metrics.proceeds = [{ currency: 'USD', micros: Number.MAX_SAFE_INTEGER }];
  await expect(run(input)).rejects.toMatchObject({ code: 'STORE_REJECTED' });
});
