import { describe, expect, it, vi } from 'vitest';
import type { App } from '@daybreak/contracts';
import type { StoredCredential } from '@daybreak/core';
import type { SalesDayRow } from '@daybreak/db';

const installs = vi.fn(async (_pkg: string, month: string) =>
  month === '2026-11'
    ? [
        {
          date: '2026-11-27',
          userInstalls: 4,
          userUninstalls: 0,
          deviceInstalls: 5,
          updates: 9,
          activeDevices: 10,
        },
        {
          date: '2026-11-28',
          userInstalls: 2,
          userUninstalls: 1,
          deviceInstalls: 2,
          updates: 3,
          activeDevices: 11,
        },
      ]
    : null,
);
vi.mock('@daybreak/connector-google-play', () => ({
  createPlayReportsReader: () => ({ installs }),
  parseServiceAccount: () => ({}),
}));
const { syncPlaySales } = await import('./play-sales-sync');

const NOW = Date.UTC(2026, 10, 29, 12);
const app = { id: 'a1', name: 'EatWise', packageName: 'com.eats', playCredentialId: 'p1' } as App;
const cred = (bucket?: string) =>
  ({
    id: 'p1',
    kind: 'play',
    meta: bucket ? { reportsBucket: bucket } : {},
  }) as unknown as StoredCredential;

function repo() {
  const rows: SalesDayRow[] = [];
  return {
    rows,
    upsert: (r: Omit<SalesDayRow, 'store'> & { store?: SalesDayRow['store'] }) =>
      void rows.push({ ...r, store: r.store ?? 'app_store' }),
    range: (_ids: string[], from: string, to: string, store = 'app_store') =>
      rows.filter((r) => r.store === store && r.date >= from && r.date <= to),
    latestAvailable: () => null,
    lastFetchedAt: () => null,
  };
}

describe('Google Play installs sync', () => {
  it('does nothing until a reports bucket is saved', async () => {
    const sales = repo();
    const n = await syncPlaySales(
      'p1',
      cred(),
      { apps: { list: () => [app] }, sales, secret: vi.fn() },
      NOW,
      90,
    );
    expect(n).toBe(0);
    expect(installs).not.toHaveBeenCalled();
  });

  it('reads each month for the app and stores Play rows apart from App Store rows', async () => {
    const sales = repo();
    const secret = vi.fn(async () => ({ kind: 'play' as const, secret: '{}', meta: {} }));
    const n = await syncPlaySales(
      'p1',
      cred('pubsite_prod_rev_0123456789'),
      { apps: { list: () => [app] }, sales, secret },
      NOW,
      90,
    );
    // 90 days back from Nov 28 spans Aug 31 – Nov 28: four monthly files.
    expect(n).toBe(4);
    expect(installs.mock.calls.map((c) => c[1])).toEqual([
      '2026-11',
      '2026-10',
      '2026-09',
      '2026-08',
    ]);
    expect(sales.rows).toHaveLength(2);
    expect(sales.rows.every((r) => r.store === 'google_play')).toBe(true);
    expect(sales.rows[0]?.raw).toMatchObject({
      firstTimeDownloads: 4,
      updates: 9,
      redownloads: 0,
      proceeds: [],
    });
  });
});
