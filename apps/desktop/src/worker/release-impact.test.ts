import { expect, it, vi } from 'vitest';
import { AppSchema, CredentialSummarySchema, SalesMetricsSchema } from '@daybreak/contracts';
import type { StoredCredential } from '@daybreak/core';
import { makeReadReleaseImpact } from './release-impact';

it('reads saved app/store/date-specific evidence without writes or network dependencies', async () => {
  const app = AppSchema.parse({
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Example',
    bundleId: 'app.example',
    packageName: null,
    ascAppId: '123',
    ascCredentialId: 'key',
    playCredentialId: null,
    repoPath: null,
    createdAt: 1,
  });
  const credential: StoredCredential = {
    ...CredentialSummarySchema.parse({
      id: 'key',
      kind: 'asc',
      label: 'Key',
      last4: '1234',
      detail: '',
      addedAt: 1,
      vendorNumber: '1234',
    }),
    secretRef: 'secret:test',
    fingerprint: 'test',
    meta: { vendorNumber: '1234' },
  };
  const raw = SalesMetricsSchema.parse({
    firstTimeDownloads: 3,
    redownloads: 0,
    updates: 0,
    appRefundUnits: 0,
    inAppPurchaseUnits: 0,
    otherUnits: 0,
    proceeds: [],
    customerSales: [],
    matchedRows: 0,
    unquantifiedAdjustmentRows: 0,
    moneyTotalsComplete: true,
  });
  const rows = Array.from({ length: 14 }, (_, i) => ({
    appId: app.id,
    store: 'app_store' as const,
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    status: 'available' as const,
    raw,
    fetchedAt: 1,
  }));
  const range = vi.fn(() => rows);
  const upsert = vi.fn();
  const set = vi.fn();
  const reviewWindow = vi.fn(() => ({ count: 0, lowRated: 0, ratingTotal: 0, samples: [] }));
  const analyze = makeReadReleaseImpact({
    apps: { get: (id) => (id === app.id ? app : null), list: () => [app] },
    credentials: { get: () => credential },
    sales: { range, upsert, latestAvailable: () => '2026-11-14', lastFetchedAt: () => 1 },
    settings: { get: () => null, set, spentSince: () => 0, recordUsage: vi.fn() },
    reviewImpact: { reviewWindow },
    now: () => Date.parse('2026-11-29T12:00:00Z'),
  });
  const result = await analyze({ appId: app.id, releasedOn: '2026-11-08' });
  expect(result.status).toBe('ready');
  expect(result.downloads).toMatchObject({
    before: 21,
    after: 21,
    change: 0,
    percentBasisPoints: 0,
  });
  expect(range).toHaveBeenCalledWith([app.id], '2026-11-01', '2026-11-14', 'app_store');
  expect(reviewWindow).toHaveBeenCalledWith(
    app.id,
    'app_store',
    Date.parse('2026-11-01T00:00:00Z'),
    Date.parse('2026-11-08T00:00:00Z'),
  );
  expect(reviewWindow).toHaveBeenCalledWith(
    app.id,
    'app_store',
    Date.parse('2026-11-08T00:00:00Z'),
    Date.parse('2026-11-15T00:00:00Z'),
  );
  expect(upsert).not.toHaveBeenCalled();
  expect(set).not.toHaveBeenCalled();
  await expect(
    analyze({ appId: '22222222-2222-4222-8222-222222222222', releasedOn: '2026-11-08' }),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});
