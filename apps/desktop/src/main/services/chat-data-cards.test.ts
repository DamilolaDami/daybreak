import { expect, it } from 'vitest';
import { SalesSummarySchema, ReleaseImpactSchema } from '@daybreak/contracts';
import { salesHistoryCard, releaseImpactCard } from './chat-data-cards';
const id = '11111111-1111-4111-8111-111111111111';
const totals = {
  firstTimeDownloads: 0,
  redownloads: 0,
  updates: 0,
  appRefundUnits: 0,
  inAppPurchaseUnits: 0,
  proceeds: [],
  customerSales: [],
  daysAvailable: 0,
  moneyComplete: true,
};
it('builds trusted sales charts from reports and preserves real zero versus missing data', () => {
  const metrics = {
    ...totals,
    otherUnits: 0,
    matchedRows: 0,
    unquantifiedAdjustmentRows: 0,
    moneyTotalsComplete: true,
  };
  const summary = SalesSummarySchema.parse({
    store: 'app_store',
    stores: ['app_store'],
    setup: 'ready',
    credentialId: null,
    days: [
      { date: '2026-11-01', status: 'available', metrics },
      { date: '2026-11-02', status: 'missing', metrics: null },
    ],
    totals: { ...totals, daysAvailable: 1 },
    previous: totals,
    lastSyncedAt: null,
    lastError: null,
  });
  const card = salesHistoryCard(id, summary);
  expect(card.origin).toBe('tool');
  const chart = card.blocks.find((b) => b.kind === 'chart');
  expect(chart?.series[0]?.values).toEqual([0, null]);
  expect(card.blocks).toContainEqual(
    expect.objectContaining({ kind: 'callout', title: 'Incomplete reporting window' }),
  );
  const empty = salesHistoryCard(id, { ...summary, totals });
  const metricsBlock = empty.blocks.find((b) => b.kind === 'metrics');
  expect(metricsBlock?.items.map((item) => item.value)).toEqual([null, null, null]);
});
it('withholds release deltas and charts until the comparison is ready and labels Play as installs', () => {
  const reviews = { count: 0, lowRated: 0, ratingTotal: 0, samples: [] };
  const report = ReleaseImpactSchema.parse({
    input: { appId: id, store: 'google_play', releasedOn: '2026-11-08' },
    appName: 'Example',
    setup: 'ready',
    status: 'incomplete',
    before: { from: '2026-11-01', to: '2026-11-07', totals, reviews },
    after: { from: '2026-11-08', to: '2026-11-14', totals, reviews },
    downloads: { before: 0, after: 0, change: null, percentBasisPoints: null },
    updates: null,
    refunds: null,
    days: [],
    lastSyncedAt: null,
    lastError: null,
    analyzedAt: 1,
    proceeds: [],
    findings: ['Reports missing'],
    limitations: ['Association is not causal proof'],
    hypotheses: [],
  });
  const card = releaseImpactCard(report);
  expect(card.blocks.some((b) => b.kind === 'chart')).toBe(false);
  const block = card.blocks.find((b) => b.kind === 'metrics');
  expect(block?.items.map((item) => item.value)).toEqual([null, null, null]);
  expect(block?.items[0]?.label).toBe('Before installs');
});
