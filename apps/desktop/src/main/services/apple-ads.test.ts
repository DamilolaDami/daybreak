import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { AsoPopularitySchema } from '@daybreak/contracts';
import type { StoredCredential } from '@daybreak/core';

const store = new Map<string, string>();
vi.mock('./secrets', () => ({
  secrets: async () => ({
    get: async (ref: string) => store.get(ref) ?? null,
    set: async (ref: string, v: string) => void store.set(ref, v),
  }),
}));
const pem = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  .privateKey.export({ type: 'sec1', format: 'pem' })
  .toString();
vi.mock('./credentials', async (original) => ({
  ...(await original<object>()),
  takeStaged: (id: string) => {
    if (id !== 'staged-1') throw new Error('Choose the key file again.');
    return { kind: 'apple_ads_pem', content: pem, fileName: 'private-key.pem', expires: 0 };
  },
}));
const accounts = vi.fn(async () => [{ id: 7, name: 'Fernly Ads', orgId: 40, roles: ['Admin'] }]);
const popularity = vi.fn(async (q: { terms: string[] }) =>
  q.terms.map((term) =>
    term === 'plant care'
      ? { term, popularity: 4, score: 72, rankInGenre: 12, genre: 'LIFESTYLE', week: '2026-12-06' }
      : { term, popularity: null, score: null, rankInGenre: null, genre: null, week: null },
  ),
);
vi.mock('@daybreak/connector-app-store-connect', async (original) => ({
  ...(await original<object>()),
  createAppleAdsClient: () => ({ adAccounts: accounts, popularity }),
}));
const { connectAppleAds, popularity: read, clearPopularityCache } = await import('./apple-ads');

function fakeDb() {
  const rows: StoredCredential[] = [];
  return {
    rows,
    get: async (id: string) => rows.find((r) => r.id === id) ?? null,
    findByFingerprint: async (kind: string, fp: string) =>
      rows.find((r) => r.kind === kind && r.fingerprint === fp) ?? null,
    save: async (c: Omit<StoredCredential, 'addedAt' | 'vendorNumber' | 'reportsBucket'>) => {
      const row = { ...c, addedAt: 1, vendorNumber: null, reportsBucket: null };
      const i = rows.findIndex((r) => r.id === row.id);
      if (i >= 0) rows[i] = row;
      else rows.push(row);
      return row;
    },
    list: async () => rows,
  };
}

const input = {
  clientId: 'SEARCHADS.aeb3ef5f-0c5a-4f2a-99c8-fca83f25a9',
  teamId: 'SEARCHADS.aeb3ef5f-0c5a-4f2a-99c8-fca83f25a9',
  keyId: 'A273D0D3-4D9E-458C-A173-0DB8619CA7D7',
  stagingId: 'staged-1',
};

describe('Apple Ads in main', () => {
  it('says it is not connected before any key exists', async () => {
    const out = await read(fakeDb(), { country: 'us', terms: ['plant care'] });
    expect(out).toEqual({ connected: false, country: 'us', week: null, terms: [], error: null });
    expect(popularity).not.toHaveBeenCalled();
  });

  it('checks the key against Apple before saving, and keeps the secret out of SQLite', async () => {
    const db = fakeDb();
    accounts.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'AUTH_EXPIRED' }));
    await expect(connectAppleAds(db, input)).rejects.toThrow();
    expect(db.rows).toHaveLength(0);

    const r = await connectAppleAds(db, input);
    expect(r.account).toBe('Fernly Ads');
    expect(r.credential).toMatchObject({ kind: 'apple_ads', last4: 'a7d7' });
    expect(JSON.stringify(r.credential)).not.toContain('"d"');
    const row = db.rows[0];
    expect(row?.meta).toMatchObject({ accountId: '7', keyId: input.keyId.toLowerCase() });
    expect(JSON.stringify(row)).not.toContain('PRIVATE KEY');
    expect(JSON.parse(store.get(row?.secretRef ?? '') ?? '{}')).toMatchObject({ kty: 'EC' });
  });

  it('rejects malformed IDs before calling Apple', async () => {
    accounts.mockClear();
    await expect(connectAppleAds(fakeDb(), { ...input, clientId: 'nope' })).rejects.toThrow(
      /SEARCHADS/,
    );
    expect(accounts).not.toHaveBeenCalled();
  });

  it('reads popularity once per storefront and terms, and reports errors as text', async () => {
    clearPopularityCache();
    popularity.mockClear();
    const db = fakeDb();
    await connectAppleAds(db, input);
    const q = { country: 'us', terms: ['plant care', 'fern facts'] };
    const out = AsoPopularitySchema.parse(await read(db, q));
    expect(out.week).toBe('2026-12-06');
    expect(out.terms.map((t) => [t.term, t.popularity])).toEqual([
      ['fern facts', null],
      ['plant care', 4],
    ]);
    await read(db, { ...q, terms: ['fern facts', 'plant care'] });
    expect(popularity).toHaveBeenCalledTimes(1);

    popularity.mockRejectedValueOnce(new Error('boom'));
    const failed = await read(db, { country: 'gb', terms: ['plant care'] });
    expect(failed.connected).toBe(true);
    expect(failed.error).toBeTruthy();
  });
});
