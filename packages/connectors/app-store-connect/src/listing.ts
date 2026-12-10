import { z } from 'zod';
import { appError } from '@daybreak/core';
import { ASC_BASE } from './index';
import type { AscHttp } from './subscriptions';

/**
 * The App Store listing as App Store Connect has it, plus what can be edited
 * right now. Grounded in Apple's OpenAPI spec (v4.6). Image URLs point at
 * Apple's CDN.
 *
 * Apple's rules: name and subtitle live on the *app info* and can only change
 * while a new app info is being prepared; description, keywords and What's
 * New live on a *version* and can only change while that version is being
 * prepared (or after a rejection); promotional text can change any time.
 */

export interface ListingVersion {
  id: string;
  /** The appStoreVersionLocalizations id, for edits. */
  localizationId: string | null;
  versionString: string;
  state: string;
  editable: boolean;
  locale: string | null;
  description: string | null;
  keywords: string | null;
  promotionalText: string | null;
  whatsNew: string | null;
  supportUrl: string | null;
  marketingUrl: string | null;
}

export interface ListingInfo {
  /** The appInfoLocalizations id, for edits. */
  localizationId: string | null;
  state: string;
  editable: boolean;
  name: string | null;
  subtitle: string | null;
}

export interface AppListing {
  name: string | null;
  subtitle: string | null;
  primaryCategory: string | null;
  secondaryCategory: string | null;
  privacyPolicyUrl: string | null;
  iconUrl: string | null;
  /** What customers see now (READY_FOR_SALE), if any. */
  live: ListingVersion | null;
  /** The version being prepared or in review, if any. */
  next: ListingVersion | null;
  /** App info being prepared (editable name/subtitle), if any. */
  nextInfo: ListingInfo | null;
  /** The live version's screenshots (or the next one's if never released). */
  screenshots: ScreenshotSets;
  /** The version being prepared, when there is also a live one. */
  nextScreenshots: ScreenshotSets | null;
}

export type ScreenshotSets = {
  displayType: string;
  label: string;
  urls: { url: string; width: number; height: number }[];
}[];

const Res = z.object({
  type: z.string(),
  id: z.string(),
  attributes: z.record(z.string(), z.unknown()).optional(),
  relationships: z.record(z.string(), z.unknown()).optional(),
});
const Doc = z.object({
  data: z.union([Res, z.array(Res), z.null()]),
  included: z.array(Res).optional(),
});
type R = z.infer<typeof Res>;

const parse = (b: unknown) => {
  const r = Doc.safeParse(b);
  if (!r.success)
    throw appError('STORE_REJECTED', 'App Store Connect sent an unexpected response.');
  return {
    data: Array.isArray(r.data.data) ? r.data.data : r.data.data ? [r.data.data] : [],
    included: r.data.included ?? [],
  };
};
const s = (r: R | undefined, k: string) =>
  typeof r?.attributes?.[k] === 'string' ? (r.attributes[k] as string) : null;
const rel = (r: R, k: string): string[] => {
  const d = (r.relationships?.[k] as { data?: unknown } | undefined)?.data;
  return (Array.isArray(d) ? d : d ? [d] : []).map((x) => (x as { id: string }).id);
};
const q = (path: string, params: Record<string, string | number>) =>
  `${ASC_BASE}${path}?${Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&')}`;

/** Apple image templates look like ".../{w}x{h}bb.{f}". */
export function imageUrl(
  asset: unknown,
  width: number,
): { url: string; width: number; height: number } | null {
  const a = asset as { templateUrl?: string; width?: number; height?: number } | null;
  if (!a?.templateUrl || !a.width || !a.height) return null;
  const height = Math.round((width * a.height) / a.width);
  return {
    url: a.templateUrl
      .replace('{w}', String(width))
      .replace('{h}', String(height))
      .replace('{c}', 'bb')
      .replace('{f}', 'png'),
    width,
    height,
  };
}

/** "HEALTH_AND_FITNESS" → "Health & Fitness". */
export const categoryName = (id: string | null) =>
  id
    ? id
        .replace(/^GAMES_/, 'Games: ')
        .split('_')
        .map((w) => (w === 'AND' ? '&' : w.charAt(0) + w.slice(1).toLowerCase()))
        .join(' ')
        .replace('Games: ', 'Games · ')
    : null;

const LIVE = new Set(['READY_FOR_SALE', 'READY_FOR_DISTRIBUTION']);
const DONE = new Set([
  'REPLACED_WITH_NEW_VERSION',
  'REMOVED_FROM_SALE',
  'DEVELOPER_REMOVED_FROM_SALE',
]);
/** Version states where Apple lets you edit description, keywords and What's New. */
export const EDITABLE_VERSION = new Set([
  'PREPARE_FOR_SUBMISSION',
  'DEVELOPER_REJECTED',
  'REJECTED',
  'METADATA_REJECTED',
  'INVALID_BINARY',
]);
/** App info states where Apple lets you edit name and subtitle. */
export const EDITABLE_INFO = new Set(['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED']);
const LIVE_INFO = new Set(['READY_FOR_DISTRIBUTION', 'ACCEPTED']);
/** Biggest iPhone first, then iPad, then the other platforms. */
const SCREEN_ORDER = [
  'APP_IPHONE_69',
  'APP_IPHONE_67',
  'APP_IPHONE_65',
  'APP_IPHONE_61',
  'APP_IPHONE_58',
  'APP_IPHONE_55',
  'APP_IPHONE_47',
  'APP_IPHONE_40',
  'APP_IPHONE_35',
  'APP_IPAD_PRO_3GEN_129',
  'APP_IPAD_PRO_129',
  'APP_IPAD_PRO_3GEN_11',
  'APP_IPAD_105',
  'APP_IPAD_97',
  'APP_DESKTOP',
  'APP_APPLE_VISION_PRO',
  'APP_APPLE_TV',
  'APP_WATCH_ULTRA',
  'APP_WATCH_SERIES_10',
  'APP_WATCH_SERIES_7',
  'APP_WATCH_SERIES_4',
  'APP_WATCH_SERIES_3',
];

const infoState = (r: R | undefined) => s(r, 'state') ?? s(r, 'appStoreState') ?? 'UNKNOWN';

export async function readListing(
  http: AscHttp,
  ascAppId: string,
  preferLocale = 'en-US',
): Promise<AppListing> {
  const app = encodeURIComponent(ascAppId);
  const pickLocale = <T extends R>(list: (T | undefined)[]) =>
    list.find((l) => s(l, 'locale') === preferLocale) ??
    list.find((l) => s(l, 'locale')?.startsWith('en')) ??
    list[0];

  // App infos: the live one (shown) and, during a new version, an editable one.
  const infos = parse(
    await http.get(
      q(`/v1/apps/${app}/appInfos`, {
        include: 'appInfoLocalizations,primaryCategory,secondaryCategory',
        limit: 5,
        'limit[appInfoLocalizations]': 50,
      }),
    ),
  );
  const infoLoc = (info: R | undefined) =>
    info
      ? pickLocale(
          rel(info, 'appInfoLocalizations').map((id) =>
            infos.included.find((r) => r.type === 'appInfoLocalizations' && r.id === id),
          ),
        )
      : undefined;
  const liveInfo = infos.data.find((i) => LIVE_INFO.has(infoState(i))) ?? infos.data[0];
  const editInfo = infos.data.find((i) => EDITABLE_INFO.has(infoState(i)));
  const shownLoc = infoLoc(liveInfo);
  const editLoc = infoLoc(editInfo);

  // Versions: no sort on this endpoint, so pick by state.
  const versions = parse(
    await http.get(q(`/v1/apps/${app}/appStoreVersions`, { 'filter[platform]': 'IOS', limit: 10 })),
  ).data;
  const liveV = versions.find((v) => LIVE.has(s(v, 'appStoreState') ?? ''));
  const nextV = versions.find(
    (v) => !LIVE.has(s(v, 'appStoreState') ?? '') && !DONE.has(s(v, 'appStoreState') ?? ''),
  );

  async function version(v: R | undefined): Promise<ListingVersion | null> {
    if (!v) return null;
    const l = parse(
      await http.get(q(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`, { limit: 50 })),
    ).data;
    const pick = pickLocale(l);
    const state = s(v, 'appStoreState') ?? 'UNKNOWN';
    return {
      id: v.id,
      localizationId: pick?.id ?? null,
      versionString: s(v, 'versionString') ?? '',
      state,
      editable: EDITABLE_VERSION.has(state),
      locale: s(pick, 'locale'),
      description: s(pick, 'description'),
      keywords: s(pick, 'keywords'),
      promotionalText: s(pick, 'promotionalText'),
      whatsNew: s(pick, 'whatsNew'),
      supportUrl: s(pick, 'supportUrl'),
      marketingUrl: s(pick, 'marketingUrl'),
    };
  }
  const live = await version(liveV);
  const next = await version(nextV);

  // Screenshots per version: customers see the live ones, but new uploads
  // land on the version being prepared, so the page needs both.
  async function shotsOf(localizationId: string | null | undefined): Promise<ScreenshotSets> {
    if (!localizationId) return [];
    const sets = parse(
      await http.get(
        q(`/v1/appStoreVersionLocalizations/${localizationId}/appScreenshotSets`, {
          include: 'appScreenshots',
          limit: 30,
          'limit[appScreenshots]': 10,
        }),
      ),
    );
    const ordered = [...sets.data].sort(
      (a, b) => rank(s(a, 'screenshotDisplayType')) - rank(s(b, 'screenshotDisplayType')),
    );
    // Every device family the app has screenshots for (the page has a switcher).
    // Images Apple is still processing have no asset yet, so they are skipped.
    const out: ScreenshotSets = [];
    for (const set of ordered) {
      const urls = rel(set, 'appScreenshots')
        .map((id) => sets.included.find((r) => r.type === 'appScreenshots' && r.id === id))
        .map((r) => imageUrl(r?.attributes?.imageAsset, 392))
        .filter((x): x is NonNullable<typeof x> => x !== null);
      const displayType = s(set, 'screenshotDisplayType') ?? '';
      if (urls.length) out.push({ displayType, label: deviceLabel(displayType), urls });
    }
    return out;
  }
  const [screenshots, nextScreenshots] = await Promise.all([
    shotsOf(live?.localizationId ?? next?.localizationId),
    live && next ? shotsOf(next.localizationId) : Promise.resolve(null),
  ]);

  // Icon from the newest build.
  const builds = parse(
    await http.get(
      q('/v1/builds', {
        'filter[app]': ascAppId,
        sort: '-uploadedDate',
        limit: 1,
        'fields[builds]': 'iconAssetToken',
      }),
    ),
  ).data;
  const icon = imageUrl(builds[0]?.attributes?.iconAssetToken, 256);

  const cat = (k: string) => (liveInfo ? (rel(liveInfo, k)[0] ?? null) : null);
  return {
    name: s(shownLoc, 'name'),
    subtitle: s(shownLoc, 'subtitle'),
    privacyPolicyUrl: s(shownLoc, 'privacyPolicyUrl'),
    primaryCategory: categoryName(cat('primaryCategory')),
    secondaryCategory: categoryName(cat('secondaryCategory')),
    iconUrl: icon?.url ?? null,
    live,
    next,
    nextInfo: editInfo
      ? {
          localizationId: editLoc?.id ?? null,
          state: infoState(editInfo),
          editable: Boolean(editLoc),
          name: s(editLoc, 'name'),
          subtitle: s(editLoc, 'subtitle'),
        }
      : null,
    screenshots,
    nextScreenshots,
  };
}

function rank(t: string | null) {
  const i = SCREEN_ORDER.indexOf(t ?? '');
  return i < 0 ? 99 : i;
}

/** "APP_IPHONE_67" → "iPhone 6.7″", "APP_IPAD_PRO_3GEN_129" → "iPad 12.9″". */
export function deviceLabel(t: string): string {
  const inches = (d: string) => `${d.slice(0, -1)}.${d.slice(-1)}″`;
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^APP_IPHONE_(\d+)$/))) return `iPhone ${inches(m[1] ?? '')}`;
  if ((m = t.match(/^APP_IPAD(?:_PRO)?(?:_3GEN)?_(\d+)$/)))
    return `iPad ${m[1] === '11' ? '11″' : inches(m[1] ?? '')}`;
  if (t === 'APP_DESKTOP') return 'Mac';
  if (t === 'APP_APPLE_TV') return 'Apple TV';
  if (t === 'APP_APPLE_VISION_PRO') return 'Apple Vision Pro';
  if (t.startsWith('APP_WATCH')) return `Apple Watch${t.includes('ULTRA') ? ' Ultra' : ''}`;
  // Types Apple adds later (e.g. APP_IPHONE_DUO): readable, Apple's casing.
  return t
    .replace(/^APP_/, '')
    .split('_')
    .map(
      (w) =>
        ({ IPHONE: 'iPhone', IPAD: 'iPad', TV: 'TV' })[w] ?? w.charAt(0) + w.slice(1).toLowerCase(),
    )
    .join(' ');
}

export const VERSION_FIELDS = ['description', 'keywords', 'promotionalText', 'whatsNew'] as const;
export const INFO_FIELDS = ['name', 'subtitle'] as const;
export type ListingField = (typeof VERSION_FIELDS)[number] | (typeof INFO_FIELDS)[number];

/**
 * Change one listing field. Reads the current value first: if it is not what
 * the plan expected (someone edited it in App Store Connect since), it stops
 * instead of overwriting. Setting the same value again is a no-op.
 */
export async function updateListingField(
  http: AscHttp,
  input: {
    target: 'version' | 'info';
    localizationId: string;
    field: ListingField;
    before: string | null;
    after: string;
  },
): Promise<{ changed: boolean }> {
  const path =
    input.target === 'version'
      ? `/v1/appStoreVersionLocalizations/${encodeURIComponent(input.localizationId)}`
      : `/v1/appInfoLocalizations/${encodeURIComponent(input.localizationId)}`;
  const current = parse(await http.get(`${ASC_BASE}${path}`)).data[0];
  if (!current)
    throw appError('NOT_FOUND', 'That listing text no longer exists in App Store Connect.');
  const now = s(current, input.field);
  if ((now ?? '') === input.after) return { changed: false };
  if ((now ?? '') !== (input.before ?? '')) {
    throw appError(
      'STORE_REJECTED',
      'This text changed in App Store Connect after the plan was drafted, so Daybreak left it alone. Draft the change again.',
    );
  }
  await http.patch(path, {
    data: {
      type: input.target === 'version' ? 'appStoreVersionLocalizations' : 'appInfoLocalizations',
      id: input.localizationId,
      attributes: { [input.field]: input.after },
    },
  });
  return { changed: true };
}

/** Apple's limit for a developer response. */
export const ASC_REPLY_LIMIT = 5970;

/**
 * Reply to an App Store review. Never overwrites: if the review already has a
 * different response it stops; the same text again is a no-op.
 */
export async function replyToAscReview(
  http: AscHttp,
  input: { storeReviewId: string; body: string },
): Promise<{ changed: boolean }> {
  if (input.body.length > ASC_REPLY_LIMIT)
    throw appError('INVALID_INPUT', `Replies are limited to ${ASC_REPLY_LIMIT} characters.`);
  const existing = await http.getOrNull(
    `${ASC_BASE}/v1/customerReviews/${encodeURIComponent(input.storeReviewId)}/response`,
  );
  const current = existing ? parse(existing).data[0] : undefined;
  if (current) {
    if (s(current, 'responseBody') === input.body) return { changed: false };
    throw appError(
      'STORE_REJECTED',
      'This review already has a reply. Edit it in App Store Connect if you want to change it.',
    );
  }
  await http.post('/v1/customerReviewResponses', {
    data: {
      type: 'customerReviewResponses',
      attributes: { responseBody: input.body },
      relationships: { review: { data: { type: 'customerReviews', id: input.storeReviewId } } },
    },
  });
  return { changed: true };
}
