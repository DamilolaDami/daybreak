import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, AppEvent } from '@daybreak/contracts';
import type { StoredCredential } from '@daybreak/core';
import type { SalesDayRow } from '@daybreak/db';

const salesReport = vi.fn<(i: { reportDate: string }) => Promise<Uint8Array | null>>();
const summarize = vi.fn(async (_bytes: Uint8Array, app: { appleId: string }) => ({
  firstTimeDownloads: app.appleId === '111' ? 5 : 2,
  redownloads: 0,
  updates: 0,
  appRefundUnits: 0,
  inAppPurchaseUnits: 0,
  otherUnits: 0,
  proceeds: [{ currency: 'USD', micros: 1_000_000 }],
  customerSales: [],
  matchedRows: 1,
  unquantifiedAdjustmentRows: 0,
  moneyTotalsComplete: true,
  versions: [{ version: '1.0', units: 1 }],
}));
vi.mock('@daybreak/connector-app-store-connect', () => ({
  createAscClient: () => ({
    listApps: async () => [
      { id: '111', sku: 'SKU1' },
      { id: '222', sku: 'SKU2' },
    ],
    salesReport,
  }),
  summarizeSalesReport: summarize,
}));

const { salesOverview, salesSummary, syncSales } = await import('./sales-sync');

const NOW = Date.UTC(2026, 10, 29, 12);
const app = (id: string, ascAppId: string, cred = 'k1'): App => ({
  id,
  name: id,
  bundleId: null,
  packageName: null,
  ascAppId,
  ascCredentialId: cred,
  playCredentialId: null,
  repoPath: null,
  createdAt: 1,
});
const cred = (vendorNumber?: string): StoredCredential => ({
  id: 'k1',
  kind: 'asc',
  label: 'Key',
  last4: 'ABCD',
  detail: '',
  addedAt: 1,
  secretRef: 'secret:asc:k1',
  fingerprint: '',
  meta: vendorNumber ? { issuerId: 'i', keyId: 'k', vendorNumber } : { issuerId: 'i', keyId: 'k' },
  vendorNumber: vendorNumber ?? null,
  reportsBucket: null,
});

function setup(vendor: string | null = '8123') {
  const rows: SalesDayRow[] = [];
  const kv = new Map<string, unknown>();
  const events: AppEvent[] = [];
  const apps = [app('a1', '111'), app('a2', '222')];
  const deps = {
    apps: { list: () => apps, get: (id: string) => apps.find((a) => a.id === id) ?? null },
    credentials: { get: () => cred(vendor ?? undefined) },
    sales: {
      upsert: (r: Omit<SalesDayRow, never>) => {
        const i = rows.findIndex((x) => x.appId === r.appId && x.date === r.date);
        if (i >= 0) rows[i] = r;
        else rows.push(r);
      },
      range: (ids: string[], from: string, to: string) =>
        rows
          .filter((r) => ids.includes(r.appId) && r.date >= from && r.date <= to)
          .sort((a, b) => a.date.localeCompare(b.date)),
      latestAvailable: (ids: string[]) =>
        rows
          .filter((r) => ids.includes(r.appId) && r.status === 'available')
          .map((r) => r.date)
          .sort()
          .at(-1) ?? null,
      lastFetchedAt: () => null,
    },
    settings: {
      get: (k: string) => (kv.get(k) as never) ?? null,
      set: (k: string, v: unknown) => void kv.set(k, v),
      spentSince: () => 0,
    },
    secret: async () => ({
      kind: 'asc' as const,
      secret: 'pem',
      meta: { issuerId: 'i', keyId: 'k' },
    }),
    emit: (e: AppEvent) => void events.push(e),
    now: () => NOW,
  };
  return { deps: deps as unknown as Parameters<typeof syncSales>[1], rows, events, kv };
}

describe('sales sync', () => {
  beforeEach(() => {
    salesReport.mockReset();
    summarize.mockClear();
  });

  it('does nothing until a vendor number is saved', async () => {
    const { deps, events } = setup(null);
    await syncSales('k1', deps);
    expect(salesReport).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it('fetches one vendor report per day and stores each app’s slice', async () => {
    salesReport.mockImplementation(async ({ reportDate }) =>
      reportDate === '2026-11-28' ? null : new Uint8Array([1]),
    );
    const { deps, rows, events } = setup();
    await syncSales('k1', deps);
    expect(salesReport).toHaveBeenCalledTimes(90);
    // Newest first, so recent days fill in first.
    expect(salesReport.mock.calls[0]?.[0]).toMatchObject({
      reportDate: '2026-11-28',
      frequency: 'DAILY',
    });
    expect(
      rows
        .filter((r) => r.date === '2026-11-27')
        .map((r) => r.appId)
        .sort(),
    ).toEqual(['a1', 'a2']);
    expect(rows.find((r) => r.date === '2026-11-28')).toMatchObject({
      status: 'unavailable',
      raw: null,
    });
    expect(events.at(-1)).toEqual({
      type: 'sales.synced',
      credentialId: 'k1',
      fetched: 90,
      failed: false,
    });

    // A second run only retries the unpublished recent day once it's stale.
    salesReport.mockClear();
    await syncSales('k1', deps);
    expect(salesReport).not.toHaveBeenCalled();

    // Days saved before versions were kept are fetched once more.
    const old = rows.find((r) => r.date === '2026-11-20' && r.appId === 'a1');
    if (!old || typeof old.raw !== 'object' || old.raw === null) throw new Error('expected a row');
    old.raw = { ...old.raw, versions: undefined };
    await syncSales('k1', deps);
    expect(salesReport.mock.calls.map(([q]) => q.reportDate)).toEqual(['2026-11-20']);
  });

  it('records a readable error instead of throwing', async () => {
    salesReport.mockRejectedValue(new Error('boom'));
    const { deps, events, kv } = setup();
    await syncSales('k1', deps);
    expect(events.at(-1)).toMatchObject({ type: 'sales.synced', failed: true });
    expect(kv.get('sales.status.k1')).toMatchObject({ at: NOW });
  });

  it('summarizes one app and adds up apps for Today', async () => {
    salesReport.mockResolvedValue(new Uint8Array([1]));
    const { deps } = setup();
    await syncSales('k1', deps);
    const s = salesSummary('a1', 7, deps);
    expect(s.setup).toBe('ready');
    expect(s.days).toHaveLength(7);
    expect(s.totals).toMatchObject({ firstTimeDownloads: 35, daysAvailable: 7 });
    expect(s.totals.proceeds).toEqual([{ currency: 'USD', micros: 7_000_000 }]);
    expect(s.previous.firstTimeDownloads).toBe(35);

    const o = salesOverview(deps);
    expect(o).toMatchObject({ configured: true, date: '2026-11-28', firstTimeDownloads: 7 });
    expect(o.proceeds).toEqual([{ currency: 'USD', micros: 2_000_000 }]);
  });

  it('says why an app has no numbers', () => {
    const { deps } = setup(null);
    expect(salesSummary('a1', 7, deps).setup).toBe('needs_vendor');
  });
});
