import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { decodeJwt, decodeProtectedHeader } from 'jose';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ADS_BASE, ADS_TOKEN_URL, createAppleAdsClient, lastWeeks, parseAdsKey } from './apple-ads';

const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const NOW = Date.UTC(2026, 11, 7, 12); // a Monday
const sec1 = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  .privateKey.export({ type: 'sec1', format: 'pem' })
  .toString();
const creds = {
  clientId: 'SEARCHADS.aeb3ef5f-0c5a-4f2a-99c8-fca83f25a9',
  teamId: 'SEARCHADS.aeb3ef5f-0c5a-4f2a-99c8-fca83f25a9',
  keyId: 'a273d0d3-4d9e-458c-a173-0db8619ca7d7',
  privateKey: parseAdsKey(sec1),
};
const client = () => createAppleAdsClient(creds, { now: () => NOW, sleep: async () => undefined });

function tokenHandler(seen: { form?: URLSearchParams; calls: number }) {
  return http.post(ADS_TOKEN_URL, async ({ request }) => {
    seen.calls += 1;
    seen.form = new URLSearchParams(await request.text());
    return HttpResponse.json({ access_token: 'tok', token_type: 'Bearer', expires_in: 3600 });
  });
}

describe('Apple Ads key file', () => {
  it('accepts the SEC1 key Apple’s openssl command makes, and PKCS#8, as a JWK', () => {
    expect(JSON.parse(creds.privateKey)).toMatchObject({ kty: 'EC', crv: 'P-256' });
    const pkcs8 = createPrivateKey(sec1).export({ type: 'pkcs8', format: 'pem' }).toString();
    expect(parseAdsKey(pkcs8)).toBe(creds.privateKey);
  });

  it('rejects other files and other curves', () => {
    expect(() => parseAdsKey('hello')).toThrow(/not an Apple Ads private key/);
    const p384 = generateKeyPairSync('ec', { namedCurve: 'secp384r1' })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    expect(() => parseAdsKey(p384)).toThrow(/P-256/);
  });
});

describe('Apple Ads client', () => {
  it('signs a client secret, gets a token once, and lists ad accounts', async () => {
    const seen = { calls: 0 } as { form?: URLSearchParams; calls: number };
    let auth = '';
    server.use(
      tokenHandler(seen),
      http.get(`${ADS_BASE}/v1/acls`, ({ request }) => {
        auth = request.headers.get('authorization') ?? '';
        expect(request.headers.get('x-ap-context')).toBeNull();
        return HttpResponse.json({
          result: { acls: [{ adAccount: { id: 7, name: 'Fernly', orgId: 40 }, roles: ['Admin'] }] },
        });
      }),
    );
    const c = client();
    expect(await c.adAccounts()).toEqual([{ id: 7, name: 'Fernly', orgId: 40, roles: ['Admin'] }]);
    await c.adAccounts();
    expect(seen.calls).toBe(1);
    expect(auth).toBe('Bearer tok');
    expect(seen.form?.get('grant_type')).toBe('client_credentials');
    expect(seen.form?.get('scope')).toBe('searchadsorg');
    const secret = seen.form?.get('client_secret') ?? '';
    expect(decodeProtectedHeader(secret)).toMatchObject({ alg: 'ES256', kid: creds.keyId });
    expect(decodeJwt(secret)).toMatchObject({
      iss: creds.teamId,
      sub: creds.clientId,
      aud: 'https://appleid.apple.com',
    });
  });

  it('asks for popularity of the given terms in one storefront and keeps the latest week', async () => {
    let body: Record<string, unknown> = {};
    let context = '';
    server.use(
      tokenHandler({ calls: 0 }),
      http.post(
        `${ADS_BASE}/v1/insights/apps/search-term-popularity/query`,
        async ({ request }) => {
          body = (await request.json()) as Record<string, unknown>;
          context = request.headers.get('x-ap-context') ?? '';
          const row = (week: string, genre: string, rank: number, p5: number) => ({
            week,
            countryOrRegion: 'US',
            genre,
            searchTerm: 'plant care',
            rankInGenre: rank,
            searchPopularityInGenre: 80,
            searchPopularity1to100: p5 * 18,
            searchPopularity1to5: p5,
          });
          return HttpResponse.json({
            result: {
              rows: [
                row('2026-11-29', 'LIFESTYLE', 20, 3),
                row('2026-12-06', 'LIFESTYLE', 12, 4),
                row('2026-12-06', 'EDUCATION', 40, 4),
              ],
            },
            pagination: { offset: 0, pageSize: 1000 },
          });
        },
      ),
    );
    const out = await client().popularity({
      account: 7,
      country: 'us',
      terms: ['Plant care', 'plant care', 'fern facts'],
    });
    expect(context).toBe('adAccountId=7');
    expect(body.filters).toEqual([
      { field: 'countryOrRegion', operator: 'EQUALS', value: 'US' },
      { field: 'searchTerm', operator: 'IN', value: ['plant care', 'fern facts'] },
    ]);
    expect(body.timeRange).toEqual({
      start: '2026-11-22',
      end: '2026-12-05',
      timeZone: 'UTC',
      granularity: 'WEEKLY_SUN_SAT',
    });
    expect(out).toEqual([
      {
        term: 'plant care',
        popularity: 4,
        score: 72,
        rankInGenre: 12,
        genre: 'LIFESTYLE',
        week: '2026-12-06',
      },
      {
        term: 'fern facts',
        popularity: null,
        score: null,
        rankInGenre: null,
        genre: null,
        week: null,
      },
    ]);
  });

  it('retries a rate limit, then explains a rejected key', async () => {
    let tries = 0;
    server.use(
      tokenHandler({ calls: 0 }),
      http.get(`${ADS_BASE}/v1/acls`, () => {
        tries += 1;
        return tries === 1
          ? new HttpResponse(null, { status: 429, headers: { 'retry-after': '1' } })
          : HttpResponse.json({ result: { acls: [] } });
      }),
    );
    expect(await client().adAccounts()).toEqual([]);
    expect(tries).toBe(2);

    server.use(
      http.post(ADS_TOKEN_URL, () =>
        HttpResponse.json({ error: 'invalid_client' }, { status: 401 }),
      ),
    );
    await expect(client().adAccounts()).rejects.toMatchObject({ code: 'AUTH_EXPIRED' });
  });

  it('measures the two completed Sunday–Saturday weeks', () => {
    expect(lastWeeks(Date.UTC(2026, 11, 12, 23))).toEqual({
      start: '2026-11-22',
      end: '2026-12-05',
    });
    expect(lastWeeks(Date.UTC(2026, 11, 13, 1))).toEqual({
      start: '2026-11-29',
      end: '2026-12-12',
    });
  });
});
