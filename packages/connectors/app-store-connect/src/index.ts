import { importPKCS8, SignJWT } from 'jose';
import { z } from 'zod';
import { appError, type ReviewSource, type StoreReview } from '@daybreak/core';
import { makeSalesReportReader } from './sales-http';
import { createRateGate, gateFor, type Priority, type RateGate } from './rate-gate';

/**
 * App Store Connect API. Auth is a short-lived ES256 JWT signed with the
 * team's .p8 key (Issuer ID + Key ID). Tokens live at most 20 minutes.
 * https://developer.apple.com/documentation/appstoreconnectapi
 */

export const ASC_BASE = 'https://api.appstoreconnect.apple.com';
const TOKEN_TTL_S = 15 * 60;

export const IssuerIdSchema = z
  .string()
  .trim()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'Issuer ID is a UUID like 69a6de7f-…',
  );
export const KeyIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Z0-9]{10}$/, 'Key ID is 10 letters and digits, like 2X9R4HXF34');

export interface AscCredentials {
  issuerId: string;
  keyId: string;
  /** PKCS#8 PEM from the .p8 file. */
  privateKey: string;
}

export interface AscApp {
  id: string;
  name: string;
  bundleId: string;
  sku: string | null;
}

/** Throws INVALID_INPUT unless this looks like an App Store Connect .p8 key. */
export function parseP8(text: string): string {
  const pem = text.trim();
  if (!/^-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----$/.test(pem)) {
    throw appError('INVALID_INPUT', 'That file is not an App Store Connect key (.p8).');
  }
  return pem;
}

/** Apple names downloads `AuthKey_<KEYID>.p8`; use it to prefill the Key ID. */
export function keyIdFromFileName(fileName: string): string | null {
  return /AuthKey_([A-Z0-9]{10})\.p8$/i.exec(fileName)?.[1]?.toUpperCase() ?? null;
}

const AppsPage = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      attributes: z.object({
        name: z.string(),
        bundleId: z.string(),
        sku: z.string().nullish(),
      }),
    }),
  ),
  links: z.object({ next: z.string().url().optional() }).optional(),
});

const ErrorBody = z.object({
  errors: z.array(
    z.object({
      status: z.string().optional(),
      title: z.string().optional(),
      detail: z.string().optional(),
    }),
  ),
});

function mapError(status: number, body: unknown): Error {
  const first = ErrorBody.safeParse(body).data?.errors[0];
  if (status === 401) {
    return appError(
      'AUTH_EXPIRED',
      'Apple rejected this key. Check the Issuer ID and Key ID, and that the .p8 file belongs to that key.',
    );
  }
  if (status === 403) {
    return appError(
      'FORBIDDEN',
      'This key does not have access. Create it with the App Manager role or higher.',
    );
  }
  if (status === 429)
    return appError(
      'RATE_LIMITED',
      'App Store Connect is rate limiting requests. Try again shortly.',
      true,
    );
  if (status >= 500)
    return appError('UNAVAILABLE', 'App Store Connect is not responding. Try again shortly.', true);
  return appError(
    'STORE_REJECTED',
    first?.detail ?? first?.title ?? `App Store Connect returned ${status}.`,
  );
}

const MAX_RETRY_WAIT_MS = 10_000;
const sleepFor = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createAscClient(
  creds: AscCredentials,
  opts: {
    fetch?: typeof fetch;
    now?: () => number;
    /** Background syncs give way when the key's hourly budget runs low. */
    priority?: Priority;
    /** Defaults to the key's shared gate; a custom fetch (tests) gets its own. */
    gate?: RateGate;
    sleep?: (ms: number) => Promise<void>;
  } = {},
) {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const priority = opts.priority ?? 'user';
  const gate = opts.gate ?? (opts.fetch ? createRateGate(now) : gateFor(creds.keyId));
  const sleep = opts.sleep ?? sleepFor;
  const sent = (res: Response) => {
    // Test doubles may not carry headers; treat them as reporting nothing.
    gate.after(res.status, res.headers instanceof Headers ? res.headers : new Headers());
    return res;
  };
  let cached: { token: string; exp: number } | null = null;

  async function token(): Promise<string> {
    const nowS = Math.floor(now() / 1000);
    if (cached && cached.exp - 60 > nowS) return cached.token;
    let key: Awaited<ReturnType<typeof importPKCS8>>;
    try {
      key = await importPKCS8(creds.privateKey, 'ES256');
    } catch {
      throw appError('INVALID_INPUT', 'The .p8 file could not be read as an ES256 private key.');
    }
    const exp = nowS + TOKEN_TTL_S;
    const jwt = await new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: creds.keyId, typ: 'JWT' })
      .setIssuer(creds.issuerId)
      .setIssuedAt(nowS)
      .setExpirationTime(exp)
      .setAudience('appstoreconnect-v1')
      .sign(key);
    cached = { token: jwt, exp };
    return jwt;
  }

  async function request(
    method: 'GET' | 'POST' | 'PATCH',
    url: string,
    body?: unknown,
  ): Promise<Response> {
    gate.before(priority);
    try {
      return sent(
        await doFetch(url, {
          method,
          headers: {
            Authorization: `Bearer ${await token()}`,
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    } catch (err) {
      if ((err as { code?: string }).code) throw err;
      throw appError(
        'UNAVAILABLE',
        'Could not reach App Store Connect. Check your connection.',
        true,
      );
    }
  }

  /** DELETE one resource. Never retried; a 404 means it's already gone. */
  async function del(path: string): Promise<{ notFound: boolean }> {
    gate.before(priority);
    const res = await doFetch(`${ASC_BASE}${path}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${await token()}` },
    }).then(sent, () => {
      throw appError(
        'UNAVAILABLE',
        'Could not reach App Store Connect. Check your connection.',
        true,
      );
    });
    if (res.status === 404) return { notFound: true };
    if (!res.ok) throw mapError(res.status, await res.json().catch(() => null));
    await res.body?.cancel();
    return { notFound: false };
  }

  /**
   * A GET, retried (it's idempotent) on a 429 or 5xx with jittered backoff.
   * A 429 waits out Apple's Retry-After when that's short; a long cool-down
   * fails at once with how long to wait, instead of tying up the caller.
   */
  async function readOnce(url: string): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const res = await request('GET', url);
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= 2) return res;
      const wait = res.status === 429 ? gate.waitMs() : 500 * 2 ** attempt * (0.5 + Math.random());
      if (wait > MAX_RETRY_WAIT_MS) return res;
      await res.body?.cancel();
      await sleep(wait);
    }
  }

  const failure = (res: Response, body: unknown) =>
    res.status === 429
      ? appError(
          'RATE_LIMITED',
          `App Store Connect’s hourly limit for this key is used up. Try again in about ${Math.max(1, Math.ceil(gate.waitMs() / 60_000))} min.`,
          true,
        )
      : mapError(res.status, body);

  async function get(url: string): Promise<unknown> {
    const res = await readOnce(url);
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) throw failure(res, body);
    return body;
  }

  /** GET that returns null on 404 (e.g. "no availability set yet"). */
  async function getOrNull(url: string): Promise<unknown> {
    const res = await readOnce(url);
    const body: unknown = await res.json().catch(() => null);
    if (res.status === 404) return null;
    if (!res.ok) throw failure(res, body);
    return body;
  }

  /** PATCH a JSON:API document (an update to one resource). */
  async function patch(path: string, doc: unknown): Promise<unknown> {
    const res = await request('PATCH', `${ASC_BASE}${path}`, doc);
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) throw failure(res, body);
    return body;
  }

  /** POST a JSON:API document. Never retried: a create is not idempotent. */
  async function post(path: string, doc: unknown): Promise<unknown> {
    const res = await request('POST', `${ASC_BASE}${path}`, doc);
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) throw failure(res, body);
    return body;
  }

  return {
    token,
    salesReport: makeSalesReportReader(token, doFetch),
    get,
    getOrNull,
    post,
    patch,
    delete: del,
    /** Every app this key can see. Also proves the key works. */
    async listApps(): Promise<AscApp[]> {
      const out: AscApp[] = [];
      let url: string | undefined =
        `${ASC_BASE}/v1/apps?fields[apps]=name,bundleId,sku&limit=200&sort=name`;
      for (let page = 0; url && page < 20; page++) {
        const parsed = AppsPage.safeParse(await get(url));
        if (!parsed.success)
          throw appError('STORE_REJECTED', 'App Store Connect sent an unexpected response.');
        for (const a of parsed.data.data) {
          out.push({
            id: a.id,
            name: a.attributes.name,
            bundleId: a.attributes.bundleId,
            sku: a.attributes.sku ?? null,
          });
        }
        url = parsed.data.links?.next;
      }
      return out;
    },
  };
}

const ReviewsPage = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      attributes: z.object({
        rating: z.number().int().min(1).max(5),
        title: z.string().nullish(),
        body: z.string().nullish(),
        reviewerNickname: z.string().nullish(),
        createdDate: z.string(),
        territory: z.string().nullish(),
      }),
      relationships: z
        .object({ response: z.object({ data: z.object({ id: z.string() }).nullish() }).optional() })
        .optional(),
    }),
  ),
  links: z.object({ next: z.string().url().optional() }).optional(),
});

const MAX_REVIEW_PAGES = 50; // 10,000 reviews on a first sync

/** Customer reviews for one app, newest first. */
export function ascReviewSource(
  client: Pick<ReturnType<typeof createAscClient>, 'get'>,
): ReviewSource {
  return {
    store: 'app_store',
    async *listReviews(app, { since }) {
      let url: string | undefined =
        `${ASC_BASE}/v1/apps/${encodeURIComponent(app.storeAppId)}/customerReviews` +
        '?sort=-createdDate&limit=200&include=response' +
        '&fields[customerReviews]=rating,title,body,reviewerNickname,createdDate,territory,response';
      for (let page = 0; url && page < MAX_REVIEW_PAGES; page++) {
        const parsed = ReviewsPage.safeParse(await client.get(url));
        if (!parsed.success)
          throw appError('STORE_REJECTED', 'App Store Connect sent an unexpected review list.');
        for (const r of parsed.data.data) {
          const createdAt = Date.parse(r.attributes.createdDate);
          if (since !== undefined && createdAt < since) return;
          const review: StoreReview = {
            storeReviewId: r.id,
            rating: r.attributes.rating,
            title: r.attributes.title?.trim() || null,
            body: r.attributes.body ?? '',
            locale: null,
            territory: r.attributes.territory ?? null,
            appVersion: null,
            author: r.attributes.reviewerNickname ?? null,
            createdAt,
            updatedAt: createdAt,
            replied: Boolean(r.relationships?.response?.data),
            raw: r,
          };
          yield review;
        }
        url = parsed.data.links?.next;
      }
    },
  };
}

export * from './subscriptions';
export * from './listing';
export * from './builds';
export * from './release';
export * from './release-read';
export * from './release-state';
export * from './phased-release';
export * from './beta-feedback';
export * from './price-change';
export * from './sales';
export * from './rate-gate';
export * from './store-status';
export * from './analytics';
export * from './itunes';
export * from './screenshots';
export * from './app-store-settings';
export * from './experiments';
export * from './app-events';
export * from './custom-product-pages';
export * from './localizations';
export * from './offers';
export * from './apple-ads';
