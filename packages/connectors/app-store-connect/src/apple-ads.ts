import { createPrivateKey, type KeyObject } from 'node:crypto';
import { SignJWT } from 'jose';
import { z } from 'zod';
import { appError } from '@daybreak/core';

/**
 * Apple Ads Platform API, read-only: which ad accounts a key can see, and
 * Apple's own search popularity for terms. Auth is OAuth client credentials:
 * an ES256 client secret signed with the user's key is swapped for a one-hour
 * access token. Nothing here creates, changes or spends on campaigns.
 * https://developer.apple.com/documentation/apple-ads-platform-api
 */

export const ADS_BASE = 'https://api.ads.apple.com';
export const ADS_TOKEN_URL = 'https://appleid.apple.com/auth/oauth2/token';
/** Our client secrets live an hour; Apple allows up to 180 days. */
const SECRET_TTL_S = 60 * 60;
const MAX_TRIES = 3;

export const AdsClientIdSchema = z
  .string()
  .trim()
  .regex(/^SEARCHADS\.[0-9a-z-]{8,64}$/i, 'Client ID looks like SEARCHADS.aeb3ef5f-…');
export const AdsKeyIdSchema = z
  .string()
  .trim()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'Key ID is a UUID like a273d0d3-4d9e-…',
  );

export interface AppleAdsCredentials {
  clientId: string;
  teamId: string;
  keyId: string;
  /** The key as a JWK JSON string (from `parseAdsKey`). */
  privateKey: string;
}

/**
 * Apple's guide makes a P-256 key with `openssl ecparam`, which writes a
 * SEC1 "EC PRIVATE KEY". Accept that or PKCS#8, check the curve, and return
 * it as a JWK string, so signing later never re-parses ASN.1. Throws
 * INVALID_INPUT for anything else.
 */
export function parseAdsKey(text: string): string {
  const pem = text.trim();
  if (!/^-----BEGIN (EC )?PRIVATE KEY-----[\s\S]+-----END (EC )?PRIVATE KEY-----$/.test(pem))
    throw appError('INVALID_INPUT', 'That file is not an Apple Ads private key (.pem).');
  try {
    const key = createPrivateKey(pem);
    if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1')
      throw new Error('curve');
    return JSON.stringify(key.export({ format: 'jwk' }));
  } catch {
    throw appError(
      'INVALID_INPUT',
      'That key isn’t a P-256 (prime256v1) private key, which Apple Ads needs.',
    );
  }
}

const JwkSchema = z.object({
  kty: z.literal('EC'),
  crv: z.literal('P-256'),
  x: z.string(),
  y: z.string(),
  d: z.string(),
});
const TokenBody = z.object({ access_token: z.string().min(1), expires_in: z.number().int() });
const AclBody = z.object({
  result: z.object({
    acls: z.array(
      z.object({
        adAccount: z.object({ id: z.number().int(), name: z.string(), orgId: z.number().int() }),
        roles: z.array(z.string()),
      }),
    ),
  }),
});
const PopularityRow = z.object({
  week: z.string().optional(),
  month: z.string().optional(),
  countryOrRegion: z.string(),
  genre: z.string(),
  searchTerm: z.string(),
  rankInGenre: z.number().int().nullish(),
  searchPopularityInGenre: z.number().int().nullish(),
  searchPopularity1to100: z.number().int().nullish(),
  searchPopularity1to5: z.number().int().nullish(),
});
const PopularityBody = z.object({
  result: z.object({ rows: z.array(PopularityRow).default([]) }).nullish(),
});

export interface AdAccount {
  id: number;
  name: string;
  orgId: number;
  roles: string[];
}

/** One term as Apple reports it; a term Apple doesn't list is outside its top 500s. */
export interface AdsTermPopularity {
  term: string;
  /** 1–5, the Search Popularity shown in Apple Ads. */
  popularity: number | null;
  /** 1–100 across every genre in the storefront. */
  score: number | null;
  /** Best rank by volume inside one genre's top 500, and that genre. */
  rankInGenre: number | null;
  genre: string | null;
  /** The Sunday after the week Apple measured. */
  week: string | null;
}

function mapError(status: number): Error {
  if (status === 400 || status === 401)
    return appError(
      'AUTH_EXPIRED',
      'Apple Ads rejected this key. Check the client ID, team ID and key ID, and that the public key is uploaded in Apple Ads.',
    );
  if (status === 403)
    return appError('FORBIDDEN', 'This Apple Ads user has no API access to that ad account.');
  if (status === 429)
    return appError(
      'RATE_LIMITED',
      'Apple Ads is rate limiting requests. Try again shortly.',
      true,
    );
  if (status >= 500)
    return appError('UNAVAILABLE', 'Apple Ads is not responding. Try again shortly.', true);
  return appError('STORE_REJECTED', `Apple Ads returned ${status}.`);
}

export function createAppleAdsClient(
  creds: AppleAdsCredentials,
  opts: { fetch?: typeof fetch; now?: () => number; sleep?: (ms: number) => Promise<void> } = {},
) {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let cached: { token: string; exp: number } | null = null;

  async function clientSecret(): Promise<string> {
    const nowS = Math.floor(now() / 1000);
    let key: KeyObject;
    try {
      key = createPrivateKey({ key: JwkSchema.parse(JSON.parse(creds.privateKey)), format: 'jwk' });
    } catch {
      throw appError('INVALID_INPUT', 'The Apple Ads key could not be read. Add it again.');
    }
    return new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: creds.keyId })
      .setIssuer(creds.teamId)
      .setSubject(creds.clientId)
      .setAudience('https://appleid.apple.com')
      .setIssuedAt(nowS)
      .setExpirationTime(nowS + SECRET_TTL_S)
      .sign(key);
  }

  async function send(url: string, init: RequestInit): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await doFetch(url, {
          ...init,
          signal: AbortSignal.timeout(20_000),
          redirect: 'error',
        });
      } catch {
        throw appError('UNAVAILABLE', 'Could not reach Apple Ads. Check your connection.', true);
      }
      // Reads and token requests are safe to repeat; only 429 and 5xx are retried.
      if ((res.status === 429 || res.status >= 500) && attempt < MAX_TRIES - 1) {
        const after = Number(res.headers.get('retry-after') ?? res.headers.get('ratelimit-reset'));
        await res.body?.cancel();
        await sleep(
          Number.isFinite(after) && after > 0
            ? Math.min(after * 1000, 16_000)
            : 500 * 2 ** attempt + Math.random() * 250,
        );
        continue;
      }
      return res;
    }
  }

  async function token(): Promise<string> {
    const nowS = Math.floor(now() / 1000);
    if (cached && cached.exp - 60 > nowS) return cached.token;
    const res = await send(ADS_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: creds.clientId,
        client_secret: await clientSecret(),
        scope: 'searchadsorg',
      }).toString(),
    });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) throw mapError(res.status);
    const parsed = TokenBody.safeParse(body);
    if (!parsed.success) throw appError('STORE_REJECTED', 'Apple Ads sent an unexpected token.');
    cached = { token: parsed.data.access_token, exp: nowS + parsed.data.expires_in };
    return cached.token;
  }

  async function call(path: string, init: RequestInit & { account?: number }): Promise<unknown> {
    const res = await send(`${ADS_BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${await token()}`,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.account ? { 'X-AP-Context': `adAccountId=${init.account}` } : {}),
      },
    });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) throw mapError(res.status);
    return body;
  }

  return {
    /** Every ad account this key can see (also proves the key works). */
    async adAccounts(): Promise<AdAccount[]> {
      const parsed = AclBody.safeParse(await call('/v1/acls', { method: 'GET' }));
      if (!parsed.success) throw appError('STORE_REJECTED', 'Apple Ads sent an unexpected reply.');
      return parsed.data.result.acls.map((a) => ({ ...a.adAccount, roles: a.roles }));
    },

    /**
     * Apple's popularity for up to 100 terms in one storefront, from the last
     * two completed weeks (Apple publishes each week on Monday). Terms Apple
     * doesn't list come back with nulls.
     */
    async popularity(input: {
      account: number;
      country: string;
      terms: string[];
    }): Promise<AdsTermPopularity[]> {
      const terms = [...new Set(input.terms.map((t) => t.trim().toLowerCase()).filter(Boolean))];
      if (!terms.length) return [];
      const { start, end } = lastWeeks(now());
      const body = {
        filters: [
          { field: 'countryOrRegion', operator: 'EQUALS', value: input.country.toUpperCase() },
          { field: 'searchTerm', operator: 'IN', value: terms.slice(0, 100) },
        ],
        fields: [
          'rankInGenre',
          'searchPopularityInGenre',
          'searchPopularity1to100',
          'searchPopularity1to5',
        ],
        timeRange: { start, end, timeZone: 'UTC', granularity: 'WEEKLY_SUN_SAT' },
        pagination: { offset: 0, pageSize: 1000 },
      };
      const parsed = PopularityBody.safeParse(
        await call('/v1/insights/apps/search-term-popularity/query', {
          method: 'POST',
          body: JSON.stringify(body),
          account: input.account,
        }),
      );
      if (!parsed.success) throw appError('STORE_REJECTED', 'Apple Ads sent an unexpected reply.');
      return summarize(terms, parsed.data.result?.rows ?? []);
    },
  };
}

/** Latest week per term; a term in several genres keeps its best rank. */
function summarize(terms: string[], rows: z.infer<typeof PopularityRow>[]): AdsTermPopularity[] {
  const latest = rows.reduce((m, r) => (r.week && r.week > m ? r.week : m), '');
  return terms.map((term) => {
    const mine = rows.filter(
      (r) => r.searchTerm.toLowerCase() === term && (!latest || r.week === latest),
    );
    const best = [...mine].sort(
      (a, b) => (a.rankInGenre ?? Infinity) - (b.rankInGenre ?? Infinity),
    )[0];
    return {
      term,
      popularity: max(mine.map((r) => r.searchPopularity1to5)),
      score: max(mine.map((r) => r.searchPopularity1to100)),
      rankInGenre: best?.rankInGenre ?? null,
      genre: best?.genre ?? null,
      week: best?.week ?? null,
    };
  });
}

const max = (xs: (number | null | undefined)[]) => {
  const n = xs.filter((x): x is number => typeof x === 'number');
  return n.length ? Math.max(...n) : null;
};

/** Sunday two weeks back through the most recent Saturday, as UTC days. */
export function lastWeeks(nowMs: number): { start: string; end: string } {
  const d = new Date(nowMs);
  const day = d.getUTCDay();
  const lastSat = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day - 1);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { start: iso(lastSat - 13 * 86_400_000), end: iso(lastSat) };
}
