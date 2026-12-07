import { importPKCS8, SignJWT } from 'jose';
import { z } from 'zod';
import { appError, type ReviewSource, type StoreReview } from '@daybreak/core';

/**
 * Google Play Developer API with a service account. The account must be
 * invited in Play Console (Users and permissions) with access to each app.
 * Auth: a signed RS256 assertion exchanged for an OAuth access token.
 */

export const PLAY_BASE = 'https://androidpublisher.googleapis.com/androidpublisher/v3';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

export const PackageNameSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/, 'A package name looks like com.example.app');

const ServiceAccountSchema = z.object({
  type: z.literal('service_account'),
  project_id: z.string(),
  private_key: z.string().includes('PRIVATE KEY'),
  client_email: z.string().email(),
  token_uri: z.string().url().default('https://oauth2.googleapis.com/token'),
});

export interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}

/** Throws INVALID_INPUT unless this is a Google Cloud service-account key file. */
export function parseServiceAccount(text: string): ServiceAccount {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw appError(
      'INVALID_INPUT',
      'That file is not JSON. Download a JSON key for the service account.',
    );
  }
  const r = ServiceAccountSchema.safeParse(json);
  if (!r.success) {
    throw appError(
      'INVALID_INPUT',
      'That JSON is not a service-account key (it needs type, client_email and private_key).',
    );
  }
  return {
    projectId: r.data.project_id,
    clientEmail: r.data.client_email,
    privateKey: r.data.private_key,
    tokenUri: r.data.token_uri,
  };
}

const TokenResponse = z.object({ access_token: z.string(), expires_in: z.number() });
const GoogleError = z.object({
  error: z.union([
    z.string(),
    z.object({ message: z.string().optional(), status: z.string().optional() }),
  ]),
  error_description: z.string().optional(),
});

function googleMessage(body: unknown): string | null {
  const e = GoogleError.safeParse(body).data;
  if (!e) return null;
  return typeof e.error === 'string' ? (e.error_description ?? e.error) : (e.error.message ?? null);
}

/**
 * A cached OAuth access token for a service account and one scope (JWT
 * bearer grant). Shared by the Play API client and the reports reader.
 */
export function makeGoogleToken(
  account: ServiceAccount,
  scope: string,
  opts: { fetch?: typeof fetch; now?: () => number } = {},
): () => Promise<string> {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  let cached: { token: string; exp: number } | null = null;
  return async () => {
    const nowS = Math.floor(now() / 1000);
    if (cached && cached.exp - 60 > nowS) return cached.token;
    let key: Awaited<ReturnType<typeof importPKCS8>>;
    try {
      key = await importPKCS8(account.privateKey, 'RS256');
    } catch {
      throw appError('INVALID_INPUT', 'The private key in this JSON file could not be read.');
    }
    const assertion = await new SignJWT({ scope })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(account.clientEmail)
      .setAudience(account.tokenUri)
      .setIssuedAt(nowS)
      .setExpirationTime(nowS + 3600)
      .sign(key);
    let res: Response;
    try {
      res = await doFetch(account.tokenUri, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion,
        }),
      });
    } catch {
      throw appError('UNAVAILABLE', 'Could not reach Google. Check your connection.', true);
    }
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      throw appError(
        'AUTH_EXPIRED',
        `Google rejected this service account${googleMessage(body) ? `: ${googleMessage(body)}` : '.'} The key may have been deleted or disabled.`,
      );
    }
    const t = TokenResponse.parse(body);
    cached = { token: t.access_token, exp: nowS + t.expires_in };
    return t.access_token;
  };
}

export function createPlayClient(
  account: ServiceAccount,
  opts: { fetch?: typeof fetch; now?: () => number } = {},
) {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;

  async function send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await doFetch(url, init);
    } catch {
      throw appError('UNAVAILABLE', 'Could not reach Google. Check your connection.', true);
    }
  }

  const accessToken = makeGoogleToken(account, SCOPE, { fetch: doFetch, now });

  /** GET with the access token; maps errors the same way as checkPackage. */
  async function get(url: string, pkg: string): Promise<unknown> {
    const res = await send(url, { headers: { Authorization: `Bearer ${await accessToken()}` } });
    const body: unknown = await res.json().catch(() => null);
    if (res.ok) return body;
    if (res.status === 404)
      throw appError('NOT_FOUND', `No app with package name ${pkg} in this Play account.`);
    if (res.status === 401 || res.status === 403) {
      throw appError(
        'FORBIDDEN',
        `${account.clientEmail} has no access to ${pkg}. Invite it in Play Console → Users and permissions, then try again (it can take a few minutes).`,
      );
    }
    if (res.status === 429)
      throw appError('RATE_LIMITED', 'Google is rate limiting requests. Try again shortly.', true);
    if (res.status >= 500)
      throw appError('UNAVAILABLE', 'Google Play is not responding. Try again shortly.', true);
    throw appError('STORE_REJECTED', googleMessage(body) ?? `Google Play returned ${res.status}.`);
  }

  /** POST JSON with the access token; same error mapping as `get`. */
  async function postJson(url: string, pkg: string, body: unknown): Promise<unknown> {
    const res = await send(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const out: unknown = await res.json().catch(() => null);
    if (res.ok) return out;
    if (res.status === 401 || res.status === 403) {
      throw appError(
        'FORBIDDEN',
        `${account.clientEmail} isn’t allowed to reply to reviews for ${pkg}. Give it “Reply to reviews” in Play Console.`,
      );
    }
    if (res.status === 404)
      throw appError('NOT_FOUND', 'That review no longer exists on Google Play.');
    throw appError('STORE_REJECTED', googleMessage(out) ?? `Google Play returned ${res.status}.`);
  }

  /**
   * A JSON write (store setup). Unlike `postJson`, errors don't assume the
   * request was a review reply; 409 means it already exists.
   */
  async function writeJson(
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    pkg: string,
    body: unknown,
  ): Promise<{ ok: true; body: unknown } | { ok: false; conflict: true }> {
    const res = await send(url, {
      method,
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        'content-type': 'application/json',
      },
      ...(method === 'DELETE' ? {} : { body: JSON.stringify(body) }),
    });
    const out: unknown = await res.json().catch(() => null);
    if (res.ok) return { ok: true, body: out };
    if (res.status === 409) return { ok: false, conflict: true };
    if (res.status === 401 || res.status === 403) {
      throw appError(
        'FORBIDDEN',
        `${account.clientEmail} isn’t allowed to manage subscriptions for ${pkg}. Give it “Manage store presence” and “Manage orders and subscriptions” in Play Console.`,
      );
    }
    if (res.status === 429)
      throw appError('RATE_LIMITED', 'Google is rate limiting requests. Try again shortly.', true);
    if (res.status >= 500)
      throw appError('UNAVAILABLE', 'Google Play is not responding. Try again shortly.', true);
    throw appError('STORE_REJECTED', googleMessage(out) ?? `Google Play returned ${res.status}.`);
  }

  return {
    accessToken,
    get,
    postJson,
    writeJson,
    /**
     * Read-only proof that the service account can reach this app: list one
     * review. Needs the "View app information" and reply-to-reviews access.
     */
    async checkPackage(packageName: string): Promise<void> {
      const pkg = PackageNameSchema.parse(packageName);
      const res = await send(
        `${PLAY_BASE}/applications/${encodeURIComponent(pkg)}/reviews?maxResults=1`,
        {
          headers: { Authorization: `Bearer ${await accessToken()}` },
        },
      );
      if (res.ok) return;
      const body: unknown = await res.json().catch(() => null);
      if (res.status === 404)
        throw appError('NOT_FOUND', `No app with package name ${pkg} in this Play account.`);
      if (res.status === 401 || res.status === 403) {
        throw appError(
          'FORBIDDEN',
          `${account.clientEmail} has no access to ${pkg}. Invite it in Play Console → Users and permissions, then try again (it can take a few minutes).`,
        );
      }
      if (res.status === 429)
        throw appError(
          'RATE_LIMITED',
          'Google is rate limiting requests. Try again shortly.',
          true,
        );
      if (res.status >= 500)
        throw appError('UNAVAILABLE', 'Google Play is not responding. Try again shortly.', true);
      throw appError(
        'STORE_REJECTED',
        googleMessage(body) ?? `Google Play returned ${res.status}.`,
      );
    },
  };
}

const Timestamp = z.object({
  seconds: z.union([z.string(), z.number()]),
  nanos: z.number().optional(),
});
const PlayReviews = z.object({
  reviews: z
    .array(
      z.object({
        reviewId: z.string(),
        authorName: z.string().nullish(),
        comments: z.array(
          z.object({
            userComment: z
              .object({
                text: z.string().nullish(),
                lastModified: Timestamp,
                starRating: z.number().int().min(1).max(5),
                reviewerLanguage: z.string().nullish(),
                appVersionName: z.string().nullish(),
              })
              .optional(),
            developerComment: z.object({ text: z.string().nullish() }).optional(),
          }),
        ),
      }),
    )
    .optional(),
  tokenPagination: z.object({ nextPageToken: z.string().optional() }).optional(),
});

const MAX_REVIEW_PAGES = 30;
const toMs = (t: z.infer<typeof Timestamp>) =>
  Number(t.seconds) * 1000 + Math.round((t.nanos ?? 0) / 1e6);

/** Play prefixes a title with a tab when the reviewer wrote one. */
export function splitPlayText(text: string): { title: string | null; body: string } {
  const tab = text.indexOf('\t');
  return tab > 0
    ? { title: text.slice(0, tab).trim() || null, body: text.slice(tab + 1).trim() }
    : { title: null, body: text.trim() };
}

/**
 * Reviews for one package, newest first. Google only returns reviews from
 * roughly the last week, which is why Daybreak keeps its own history.
 */
export function playReviewSource(
  client: Pick<ReturnType<typeof createPlayClient>, 'get'>,
): ReviewSource {
  return {
    store: 'google_play',
    async *listReviews(app, { since }) {
      const pkg = PackageNameSchema.parse(app.storeAppId);
      let token: string | undefined;
      for (let page = 0; page < MAX_REVIEW_PAGES; page++) {
        const url =
          `${PLAY_BASE}/applications/${encodeURIComponent(pkg)}/reviews?maxResults=100` +
          (token ? `&token=${encodeURIComponent(token)}` : '');
        const parsed = PlayReviews.safeParse(await client.get(url, pkg));
        if (!parsed.success)
          throw appError('STORE_REJECTED', 'Google Play sent an unexpected review list.');
        for (const r of parsed.data.reviews ?? []) {
          const user = r.comments.find((c) => c.userComment)?.userComment;
          if (!user) continue;
          const at = toMs(user.lastModified);
          if (since !== undefined && at < since) return;
          const { title, body } = splitPlayText(user.text ?? '');
          const review: StoreReview = {
            storeReviewId: r.reviewId,
            rating: user.starRating,
            title,
            body,
            locale: user.reviewerLanguage ?? null,
            territory: null,
            appVersion: user.appVersionName ?? null,
            author: r.authorName?.trim() || null,
            createdAt: at,
            updatedAt: at,
            replied: r.comments.some((c) => c.developerComment),
            raw: r,
          };
          yield review;
        }
        token = parsed.data.tokenPagination?.nextPageToken;
        if (!token) return;
      }
    },
  };
}

/** Google's limit for a developer reply. */
export const PLAY_REPLY_LIMIT = 350;

/**
 * Reply to a Google Play review. Never overwrites a different existing reply;
 * the same text again is a no-op.
 */
export async function replyToPlayReview(
  client: Pick<ReturnType<typeof createPlayClient>, 'get' | 'postJson'>,
  input: { packageName: string; reviewId: string; body: string },
): Promise<{ changed: boolean }> {
  if (input.body.length > PLAY_REPLY_LIMIT)
    throw appError(
      'INVALID_INPUT',
      `Google Play replies are limited to ${PLAY_REPLY_LIMIT} characters.`,
    );
  const pkg = PackageNameSchema.parse(input.packageName);
  const base = `${PLAY_BASE}/applications/${encodeURIComponent(pkg)}/reviews/${encodeURIComponent(input.reviewId)}`;
  const current = z
    .object({
      comments: z
        .array(z.object({ developerComment: z.object({ text: z.string().nullish() }).optional() }))
        .optional(),
    })
    .safeParse(await client.get(base, pkg)).data;
  const existing =
    current?.comments?.find((c) => c.developerComment)?.developerComment?.text ?? null;
  if (existing !== null) {
    if (existing === input.body) return { changed: false };
    throw appError(
      'STORE_REJECTED',
      'This review already has a reply. Edit it in Play Console if you want to change it.',
    );
  }
  await client.postJson(`${base}:reply`, pkg, { replyText: input.body });
  return { changed: true };
}
export * from './reports';
export * from './subscriptions';
export * from './tracks';
export * from './vitals';
export * from './listing';
export * from './upload';
export * from './promote';
