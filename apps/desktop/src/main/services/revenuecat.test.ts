import { describe, expect, it, vi } from 'vitest';
import type { App } from '@daybreak/contracts';
import type { StoredCredential } from '@daybreak/core';

const store = new Map<string, string>();
vi.mock('./secrets', () => ({
  secrets: async () => ({
    get: async (ref: string) => store.get(ref) ?? null,
    set: async (ref: string, v: string) => void store.set(ref, v),
  }),
}));
const overview = vi.fn(async () => [
  {
    id: 'mrr',
    name: 'MRR',
    description: null,
    unit: '$',
    period: 'P28D',
    value: 412.5,
    updatedAt: 1,
  },
]);
vi.mock('@daybreak/connector-revenuecat', () => ({
  createRevenueCatClient: () => ({
    listProjects: async () => [{ id: 'proj1', name: 'EatWise' }],
    listApps: async () => [
      { id: 'a', name: 'iOS', store: 'app_store', bundleId: 'com.eats', packageName: null },
    ],
    overview,
  }),
}));
const { connectRevenueCat, subscriptionMetrics } = await import('./revenuecat');

const KEY = 'sk_test_0123456789abcdef';
const app = (id: string, bundleId: string | null) =>
  ({ id, name: id, bundleId, packageName: null }) as App;
const apps = async () => [app('eatwise', 'com.eats'), app('other', 'com.other')];

function fakeDb() {
  const rows: StoredCredential[] = [];
  return {
    rows,
    get: async (id: string) => rows.find((r) => r.id === id) ?? null,
    findByFingerprint: async (kind: string, fp: string) =>
      rows.find((r) => r.kind === kind && r.fingerprint === fp) ?? null,
    save: async (c: Omit<StoredCredential, 'addedAt' | 'vendorNumber' | 'reportsBucket'>) => {
      const row = { ...c, addedAt: 1, vendorNumber: null, reportsBucket: null };
      rows.push(row);
      return row;
    },
    list: async () => rows,
  };
}

describe('RevenueCat in main', () => {
  it('says what is missing before any key exists', async () => {
    const db = fakeDb();
    expect((await subscriptionMetrics(db, apps, 'eatwise')).setup).toBe('no_key');
  });

  it('verifies and encrypts the key, links apps by bundle id, and never returns it', async () => {
    const db = fakeDb();
    const r = await connectRevenueCat(db, apps, KEY);
    expect(r.linkedApps).toBe(1);
    expect(r.credential).toMatchObject({
      kind: 'revenuecat',
      label: 'RevenueCat · EatWise',
      last4: 'cdef',
    });
    expect(JSON.stringify(r)).not.toContain(KEY);
    expect(JSON.stringify(db.rows)).not.toContain(KEY);
    expect([...store.values()]).toContain(KEY);

    const m = await subscriptionMetrics(db, apps, 'eatwise', 1_000);
    expect(m).toMatchObject({
      setup: 'ready',
      projectName: 'EatWise',
      metrics: [{ id: 'mrr', value: 412.5 }],
    });
    expect((await subscriptionMetrics(db, apps, 'other')).setup).toBe('not_linked');

    // Cached for a few minutes: no second call to RevenueCat.
    await subscriptionMetrics(db, apps, 'eatwise', 2_000);
    expect(overview).toHaveBeenCalledTimes(1);
  });
});
