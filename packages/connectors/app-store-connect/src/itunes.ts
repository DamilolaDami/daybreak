import { z } from 'zod';
import { appError } from '@daybreak/core';

/**
 * Apple's public iTunes Search and Lookup APIs: what anyone sees in App
 * Store search, no key needed. Apple limits them to roughly 20 calls a minute,
 * so callers space requests out.
 * https://performance-partners.apple.com/search-api
 */

const BASE = 'https://itunes.apple.com';

const Result = z.object({
  trackId: z.number().int(),
  trackName: z.string(),
  sellerName: z.string().nullish(),
  averageUserRating: z.number().nullish(),
  userRatingCount: z.number().int().nullish(),
  formattedPrice: z.string().nullish(),
  primaryGenreName: z.string().nullish(),
  artworkUrl100: z.string().nullish(),
  description: z.string().nullish(),
  releaseNotes: z.string().nullish(),
  version: z.string().nullish(),
  currentVersionReleaseDate: z.string().nullish(),
  screenshotUrls: z.array(z.string()).nullish(),
  ipadScreenshotUrls: z.array(z.string()).nullish(),
  trackViewUrl: z.string().nullish(),
});
const Page = z.object({
  resultCount: z.number(),
  results: z.array(z.unknown()),
});

export interface StoreApp {
  id: string;
  name: string;
  seller: string | null;
  rating: number | null;
  ratings: number;
  price: string | null;
  genre: string | null;
  iconUrl: string | null;
}

export interface StoreAppDetail extends StoreApp {
  description: string;
  releaseNotes: string | null;
  version: string | null;
  updatedAt: number | null;
  screenshots: number;
  url: string | null;
}

const CountrySchema = z.string().regex(/^[a-z]{2}$/, 'Use a two-letter storefront like "us"');

async function get(url: string, doFetch: typeof fetch): Promise<z.infer<typeof Result>[]> {
  let res: Response;
  try {
    res = await doFetch(url, { signal: AbortSignal.timeout(15_000), redirect: 'error' });
  } catch {
    throw appError('UNAVAILABLE', 'Could not reach App Store search. Check your connection.', true);
  }
  if (res.status === 403 || res.status === 429) {
    await res.body?.cancel();
    throw appError(
      'RATE_LIMITED',
      'App Store search is limiting requests. Try again in a minute.',
      true,
    );
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw appError('UNAVAILABLE', 'App Store search isn’t responding. Try again shortly.', true);
  }
  const page = Page.safeParse(await res.json().catch(() => null));
  if (!page.success)
    throw appError('STORE_REJECTED', 'App Store search sent an unexpected response.');
  // One odd result (a non-app entity) never sinks the whole page.
  return page.data.results.flatMap((r) => {
    const p = Result.safeParse(r);
    return p.success ? [p.data] : [];
  });
}

const toApp = (r: z.infer<typeof Result>): StoreApp => ({
  id: String(r.trackId),
  name: r.trackName,
  seller: r.sellerName ?? null,
  rating: r.averageUserRating ?? null,
  ratings: r.userRatingCount ?? 0,
  price: r.formattedPrice ?? null,
  genre: r.primaryGenreName ?? null,
  iconUrl: r.artworkUrl100 ?? null,
});

/** The App Store's results for a search term, in order (up to 200). */
export async function searchStore(
  term: string,
  country: string,
  doFetch: typeof fetch = fetch,
): Promise<StoreApp[]> {
  const c = CountrySchema.parse(country);
  const t = term.trim();
  if (!t) return [];
  const params = new URLSearchParams({ term: t, country: c, entity: 'software', limit: '200' });
  return (await get(`${BASE}/search?${params}`, doFetch)).map(toApp);
}

/** Public listing details for up to 20 apps by App Store id. */
export async function lookupStoreApps(
  ids: string[],
  country: string,
  doFetch: typeof fetch = fetch,
): Promise<StoreAppDetail[]> {
  const c = CountrySchema.parse(country);
  const clean = [...new Set(ids.filter((i) => /^\d{1,12}$/.test(i)))].slice(0, 20);
  if (clean.length === 0) return [];
  const params = new URLSearchParams({ id: clean.join(','), country: c, entity: 'software' });
  return (await get(`${BASE}/lookup?${params}`, doFetch)).map((r) => ({
    ...toApp(r),
    description: r.description ?? '',
    releaseNotes: r.releaseNotes ?? null,
    version: r.version ?? null,
    updatedAt: r.currentVersionReleaseDate ? Date.parse(r.currentVersionReleaseDate) || null : null,
    screenshots: (r.screenshotUrls?.length ?? 0) + (r.ipadScreenshotUrls?.length ?? 0),
    url: r.trackViewUrl ?? null,
  }));
}

/** 1-based position of an app in a result list, or null if it isn't there. */
export const rankOf = (results: StoreApp[], ascAppId: string): number | null => {
  const i = results.findIndex((r) => r.id === ascAppId);
  return i < 0 ? null : i + 1;
};
