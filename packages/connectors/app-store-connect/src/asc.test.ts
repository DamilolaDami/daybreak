import { decodeJwt, decodeProtectedHeader, exportPKCS8, generateKeyPair } from 'jose';
import { describe, expect, it } from 'vitest';
import { createAscClient, IssuerIdSchema, keyIdFromFileName, KeyIdSchema, parseP8 } from './index';

const ISSUER = '69a6de7f-1234-47e3-e053-5b8c7c11a4d1';

async function creds() {
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  return { issuerId: ISSUER, keyId: '2X9R4HXF34', privateKey: await exportPKCS8(privateKey) };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('App Store Connect', () => {
  it('validates inputs and reads the key id from the file name', async () => {
    expect(IssuerIdSchema.safeParse(ISSUER).success).toBe(true);
    expect(IssuerIdSchema.safeParse('nope').success).toBe(false);
    expect(KeyIdSchema.safeParse('2X9R4HXF34').success).toBe(true);
    expect(keyIdFromFileName('AuthKey_2X9R4HXF34.p8')).toBe('2X9R4HXF34');
    expect(keyIdFromFileName('key.p8')).toBeNull();
    expect(parseP8((await creds()).privateKey)).toContain('BEGIN PRIVATE KEY');
    expect(() => parseP8('hello')).toThrow(/not an App Store Connect key/);
  });

  it('signs an ES256 token Apple accepts and pages through apps', async () => {
    const seen: string[] = [];
    const fetchFake = (async (url: string, init?: RequestInit) => {
      seen.push(url);
      const auth = new Headers(init?.headers).get('Authorization') ?? '';
      const jwt = auth.replace('Bearer ', '');
      expect(decodeProtectedHeader(jwt)).toMatchObject({
        alg: 'ES256',
        kid: '2X9R4HXF34',
        typ: 'JWT',
      });
      const claims = decodeJwt(jwt);
      expect(claims).toMatchObject({ iss: ISSUER, aud: 'appstoreconnect-v1' });
      expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBeLessThanOrEqual(20 * 60);
      return seen.length === 1
        ? json(200, {
            data: [
              { id: '1', attributes: { name: 'Lunomeal', bundleId: 'com.x.luno', sku: 'LUNO' } },
            ],
            links: { next: 'https://api.appstoreconnect.apple.com/v1/apps?cursor=2' },
          })
        : json(200, {
            data: [{ id: '2', attributes: { name: 'Habit', bundleId: 'com.x.habit' } }],
            links: {},
          });
    }) as typeof fetch;

    const apps = await createAscClient(await creds(), { fetch: fetchFake }).listApps();
    expect(apps).toEqual([
      { id: '1', name: 'Lunomeal', bundleId: 'com.x.luno', sku: 'LUNO' },
      { id: '2', name: 'Habit', bundleId: 'com.x.habit', sku: null },
    ]);
    expect(seen).toHaveLength(2);
  });

  it('turns 401 and 403 into clear messages', async () => {
    const c = await creds();
    const f = (status: number) =>
      (async () =>
        json(status, { errors: [{ status: String(status) }] })) as unknown as typeof fetch;
    await expect(createAscClient(c, { fetch: f(401) }).listApps()).rejects.toMatchObject({
      code: 'AUTH_EXPIRED',
    });
    await expect(createAscClient(c, { fetch: f(403) }).listApps()).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(createAscClient(c, { fetch: f(503) }).listApps()).rejects.toMatchObject({
      code: 'UNAVAILABLE',
      retryable: true,
    });
  });
});

describe('App Store reviews', () => {
  const page = (ids: [string, string, boolean][], next?: string) => ({
    data: ids.map(([id, date, replied]) => ({
      id,
      attributes: {
        rating: 4,
        title: ' Nice ',
        body: 'Works well',
        reviewerNickname: 'sam',
        createdDate: date,
        territory: 'GBR',
      },
      relationships: { response: { data: replied ? { id: `r-${id}` } : null } },
    })),
    links: next ? { next } : {},
  });

  it('pages newest first, marks replies, and stops at `since`', async () => {
    const { ascReviewSource } = await import('./index');
    const urls: string[] = [];
    const get = async (url: string) => {
      urls.push(url);
      return urls.length === 1
        ? page(
            [
              ['a', '2026-11-28T10:00:00Z', true],
              ['b', '2026-11-27T10:00:00Z', false],
            ],
            'https://api.appstoreconnect.apple.com/next',
          )
        : page([
            ['c', '2026-11-20T10:00:00Z', false],
            ['d', '2026-11-01T00:00:00Z', false],
          ]);
    };
    const out = [];
    for await (const r of ascReviewSource({ get }).listReviews(
      { store: 'app_store', storeAppId: '123' },
      { since: Date.parse('2026-11-10T00:00:00Z') },
    ))
      out.push(r);
    expect(out.map((r) => [r.storeReviewId, r.replied])).toEqual([
      ['a', true],
      ['b', false],
      ['c', false],
    ]);
    expect(out[0]).toMatchObject({ title: 'Nice', territory: 'GBR', author: 'sam', rating: 4 });
    expect(urls[0]).toContain(
      '/v1/apps/123/customerReviews?sort=-createdDate&limit=200&include=response',
    );
  });

  it('rejects a malformed page', async () => {
    const { ascReviewSource } = await import('./index');
    const it = ascReviewSource({ get: async () => ({ data: [{ id: 'x' }] }) }).listReviews(
      { store: 'app_store', storeAppId: '1' },
      {},
    );
    await expect(it[Symbol.asyncIterator]().next()).rejects.toMatchObject({
      code: 'STORE_REJECTED',
    });
  });
});
