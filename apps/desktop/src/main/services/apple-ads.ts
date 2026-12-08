import { randomUUID } from 'node:crypto';
import type { AsoPopularity, CredentialSummary } from '@daybreak/contracts';
import { appError, toAppError, type SecretRef, type StoredCredential } from '@daybreak/core';
import {
  AdsClientIdSchema,
  AdsKeyIdSchema,
  createAppleAdsClient,
  parseAdsKey,
} from '@daybreak/connector-app-store-connect';
import { parseOr, takeStaged, toSummary, type CredentialDb } from './credentials';
import { secrets } from './secrets';

/** Apple publishes popularity weekly; asking more often than this is wasted calls. */
const CACHE_MS = 6 * 60 * 60_000;
const cache = new Map<string, { at: number; value: AsoPopularity }>();

type Fetch = typeof fetch;

/**
 * Connect an Apple Ads API user (ADR 0027): read the picked key, prove it by
 * listing ad accounts, then save it. The key goes to the keychain-backed
 * store as a JWK; SQLite gets the IDs and the ad account it will use.
 */
export async function connectAppleAds(
  db: CredentialDb,
  input: { clientId: string; teamId: string; keyId: string; stagingId: string },
  opts: { fetch?: Fetch } = {},
): Promise<{ credential: CredentialSummary; account: string }> {
  const clientId = parseOr(AdsClientIdSchema, input.clientId);
  const teamId = parseOr(AdsClientIdSchema, input.teamId);
  const keyId = parseOr(AdsKeyIdSchema, input.keyId.toLowerCase());
  const file = takeStaged(input.stagingId, 'apple_ads_pem');
  const privateKey = parseAdsKey(file.content);

  const accounts = await createAppleAdsClient(
    { clientId, teamId, keyId, privateKey },
    opts,
  ).adAccounts();
  const account = accounts[0];
  if (!account)
    throw appError('NOT_FOUND', 'This Apple Ads user can’t see any ad accounts. Check its role.');

  const fingerprint = `${clientId}:${keyId}`;
  const existing = await db.findByFingerprint('apple_ads', fingerprint);
  const id = existing?.id ?? randomUUID();
  const secretRef: SecretRef = existing?.secretRef ?? `secret:apple_ads:${id}`;
  await (await secrets()).set(secretRef, privateKey);
  cache.clear();

  const saved = await db.save({
    id,
    kind: 'apple_ads',
    label: `Apple Ads · ${account.name}`,
    last4: keyId.slice(-4),
    detail: `Ad account ${account.id}${accounts.length > 1 ? ` · ${accounts.length} accounts, using the first` : ''} · read-only`,
    secretRef,
    fingerprint,
    meta: {
      clientId,
      teamId,
      keyId,
      accountId: String(account.id),
      accountName: account.name,
    },
  });
  return { credential: toSummary(saved), account: account.name };
}

/**
 * Apple's popularity for terms in one storefront, from the first saved Apple
 * Ads key. With no key, says so (the UI offers optional setup). Errors come
 * back as text so the rank board still renders.
 */
export async function popularity(
  db: CredentialDb,
  input: { country: string; terms: string[] },
  opts: { fetch?: Fetch; now?: () => number } = {},
): Promise<AsoPopularity> {
  const now = opts.now?.() ?? Date.now();
  const off: AsoPopularity = {
    connected: false,
    country: input.country,
    week: null,
    terms: [],
    error: null,
  };
  const key = (await db.list()).find((c) => c.kind === 'apple_ads');
  if (!key) return off;
  const terms = [...new Set(input.terms)].sort();
  const cacheKey = `${key.id}:${input.country}:${terms.join('\n')}`;
  const hit = cache.get(cacheKey);
  if (hit && now - hit.at < CACHE_MS) return hit.value;
  try {
    const value = await lookup(key, input.country, terms, opts);
    cache.set(cacheKey, { at: now, value });
    return value;
  } catch (err) {
    return { ...off, connected: true, error: toAppError(err).message };
  }
}

async function lookup(
  key: StoredCredential,
  country: string,
  terms: string[],
  opts: { fetch?: Fetch; now?: () => number },
): Promise<AsoPopularity> {
  const privateKey = await (await secrets()).get(key.secretRef);
  const { clientId, teamId, keyId, accountId } = key.meta;
  if (!privateKey || !clientId || !teamId || !keyId || !accountId)
    throw appError('NOT_FOUND', 'The Apple Ads key is missing. Add it again in Settings.');
  const rows = terms.length
    ? await createAppleAdsClient({ clientId, teamId, keyId, privateKey }, opts).popularity({
        account: Number(accountId),
        country,
        terms,
      })
    : [];
  return {
    connected: true,
    country,
    week: rows.find((r) => r.week)?.week ?? null,
    terms: rows.map(({ term, popularity, score, rankInGenre, genre }) => ({
      term,
      popularity,
      score,
      rankInGenre,
      genre,
    })),
    error: null,
  };
}

/** Test hook: forget cached replies. */
export const clearPopularityCache = () => cache.clear();
