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
vi.mock('@daybreak/connector-sentry', () => ({
  createSentryClient: () => ({
    listOrganizations: async () => [{ slug: 'acme', name: 'Acme' }],
    listProjects: async () => [
      { id: '42', slug: 'eatwise-ios', name: 'eatwise-ios', platform: 'apple-ios' },
      { id: '43', slug: 'minglee', name: 'minglee', platform: null },
      { id: '44', slug: 'minglee-android', name: 'minglee-android', platform: 'android' },
    ],
  }),
}));
const { connectSentry, linkSentry, sentryProjects } = await import('./sentry');

const TOKEN = 'sntryu_0123456789abcdef0123456789';
const app = (id: string, name: string) => ({ id, name }) as App;
const apps = async () => [
  app('11111111-1111-4111-8111-111111111111', 'EatWise: Live Healthier'),
  app('22222222-2222-4222-8222-222222222222', 'Minglee'),
];
function fakeDb() {
  const rows: StoredCredential[] = [];
  return {
    rows,
    get: async (id: string) => rows.find((r) => r.id === id) ?? null,
    findByFingerprint: async (kind: string, fp: string) =>
      rows.find((r) => r.kind === kind && r.fingerprint === fp) ?? null,
    save: async (c: Omit<StoredCredential, 'addedAt' | 'vendorNumber' | 'reportsBucket'>) => {
      const row = { ...c, addedAt: 1, vendorNumber: null, reportsBucket: null };
      const i = rows.findIndex((r) => r.id === c.id);
      if (i >= 0) rows[i] = row;
      else rows.push(row);
      return row;
    },
    list: async () => rows,
  };
}
const links = (db: ReturnType<typeof fakeDb>) => JSON.parse(db.rows[0]?.meta.links ?? '{}');

describe('Sentry in main', () => {
  it('verifies the token, keeps it out of SQLite and auto-links only unambiguous apps', async () => {
    const db = fakeDb();
    const r = await connectSentry(db, apps, { token: TOKEN, baseUrl: 'https://sentry.io' });
    expect(r).toMatchObject({
      projects: 3,
      credential: { kind: 'sentry', label: 'Sentry · Acme' },
    });
    expect(JSON.stringify(r)).not.toContain(TOKEN);
    expect(JSON.stringify(db.rows)).not.toContain(TOKEN);
    expect([...store.values()]).toContain(TOKEN);
    // EatWise matches one project; Minglee matches two, so it stays the user's call.
    expect(Object.keys(links(db))).toEqual(['11111111-1111-4111-8111-111111111111']);
    expect(await sentryProjects(db)).toHaveLength(3);
  });

  it('links, moves and unlinks an app', async () => {
    const db = fakeDb();
    await connectSentry(db, apps, { token: TOKEN, baseUrl: 'https://sentry.io' });
    const appId = '22222222-2222-4222-8222-222222222222';
    const project = { org: 'acme', id: '43', slug: 'minglee', name: 'minglee' };
    expect(await linkSentry(db, { appId, project })).toEqual({ credentialId: db.rows[0]?.id });
    expect(links(db)[appId]).toEqual(project);
    await linkSentry(db, { appId, project: null });
    expect(links(db)[appId]).toBeUndefined();
    await expect(linkSentry(db, { appId, project: { ...project, id: '999' } })).rejects.toThrow(
      'None of your Sentry tokens can see that project.',
    );
  });
});
