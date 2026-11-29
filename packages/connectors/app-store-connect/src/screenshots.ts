import { createHash } from 'node:crypto';
import { z } from 'zod';
import { appError } from '@daybreak/core';
import { deviceLabel, imageUrl } from './listing';
import { EDITABLE, parse, q, rel, str, type R } from './release-shared';
import type { AscHttp } from './subscriptions';

/**
 * Screenshots on an App Store version: one set per device size per locale,
 * up to 10 images each, in order. Writes only happen on a version that is
 * being prepared, and each executor checks App Store Connect first so a
 * retried step never uploads twice or reorders something it doesn't know.
 */

export const MAX_SHOTS_PER_SET = 10;

export interface ShotRef {
  id: string;
  fileName: string | null;
  /** MD5 of the file as uploaded (Apple's sourceFileChecksum). */
  checksum: string | null;
  url: string | null;
  /** Apple's processing state, e.g. COMPLETE, FAILED, AWAITING_UPLOAD. */
  state: string | null;
}

export interface ScreenshotSet {
  id: string;
  displayType: string;
  label: string;
  shots: ShotRef[];
}

export interface ScreenshotsView {
  version: { id: string; versionString: string; state: string; editable: boolean } | null;
  localizations: { id: string; locale: string }[];
  locale: string | null;
  localizationId: string | null;
  sets: ScreenshotSet[];
}

const RELEASED = new Set([
  'READY_FOR_SALE',
  'READY_FOR_DISTRIBUTION',
  'REPLACED_WITH_NEW_VERSION',
  'REMOVED_FROM_SALE',
  'DEVELOPER_REMOVED_FROM_SALE',
]);

const shotOf = (r: R | undefined): ShotRef | null => {
  if (!r) return null;
  const delivery = r.attributes?.assetDeliveryState as { state?: unknown } | undefined;
  return {
    id: r.id,
    fileName: str(r, 'fileName'),
    checksum: str(r, 'sourceFileChecksum'),
    url: imageUrl(r.attributes?.imageAsset, 392)?.url ?? null,
    state: typeof delivery?.state === 'string' ? delivery.state : null,
  };
};

async function setsFor(http: AscHttp, localizationId: string): Promise<ScreenshotSet[]> {
  const d = parse(
    await http.get(
      q(
        `/v1/appStoreVersionLocalizations/${encodeURIComponent(localizationId)}/appScreenshotSets`,
        {
          include: 'appScreenshots',
          limit: 30,
          'limit[appScreenshots]': MAX_SHOTS_PER_SET,
        },
      ),
    ),
  );
  return d.data.map((set) => {
    const displayType = str(set, 'screenshotDisplayType') ?? '';
    return {
      id: set.id,
      displayType,
      label: deviceLabel(displayType),
      shots: rel(set, 'appScreenshots')
        .map((id) => shotOf(d.included.find((r) => r.type === 'appScreenshots' && r.id === id)))
        .filter((s): s is ShotRef => s !== null),
    };
  });
}

/**
 * The version being prepared (or, with `which: 'live'`, the one on sale),
 * its locales, and the screenshot sets of one locale.
 */
export async function readScreenshots(
  http: AscHttp,
  ascAppId: string,
  which: 'next' | 'live',
  locale?: string,
): Promise<ScreenshotsView> {
  const versions = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appStoreVersions`, {
        'filter[platform]': 'IOS',
        limit: 10,
      }),
    ),
  ).data;
  const v =
    which === 'live'
      ? versions.find(
          (x) =>
            RELEASED.has(str(x, 'appStoreState') ?? '') &&
            str(x, 'appStoreState') !== 'REPLACED_WITH_NEW_VERSION',
        )
      : versions.find((x) => !RELEASED.has(str(x, 'appStoreState') ?? ''));
  if (!v) return { version: null, localizations: [], locale: null, localizationId: null, sets: [] };
  const state = str(v, 'appStoreState') ?? 'UNKNOWN';
  const locs = parse(
    await http.get(
      q(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`, {
        'fields[appStoreVersionLocalizations]': 'locale',
        limit: 50,
      }),
    ),
  )
    .data.map((l) => ({ id: l.id, locale: str(l, 'locale') ?? '' }))
    .sort((a, b) => a.locale.localeCompare(b.locale));
  const pick =
    locs.find((l) => l.locale === locale) ?? locs.find((l) => l.locale === 'en-US') ?? locs[0];
  return {
    version: {
      id: v.id,
      versionString: str(v, 'versionString') ?? '',
      state,
      editable: EDITABLE.has(state),
    },
    localizations: locs,
    locale: pick?.locale ?? null,
    localizationId: pick?.id ?? null,
    sets: pick ? await setsFor(http, pick.id) : [],
  };
}

const findSet = async (http: AscHttp, localizationId: string, displayType: string) =>
  (await setsFor(http, localizationId)).find((s) => s.displayType === displayType) ?? null;

async function ensureSet(http: AscHttp, localizationId: string, displayType: string) {
  const found = await findSet(http, localizationId, displayType);
  if (found) return found;
  await http.post('/v1/appScreenshotSets', {
    data: {
      type: 'appScreenshotSets',
      attributes: { screenshotDisplayType: displayType },
      relationships: {
        appStoreVersionLocalization: {
          data: { type: 'appStoreVersionLocalizations', id: localizationId },
        },
      },
    },
  });
  const made = await findSet(http, localizationId, displayType);
  if (!made)
    throw appError('STORE_REJECTED', 'App Store Connect didn’t create the screenshot set.');
  return made;
}

const UploadOps = z.array(
  z.object({
    method: z.string(),
    url: z.string().url(),
    offset: z.number().int().nonnegative(),
    length: z.number().int().positive(),
    requestHeaders: z.array(z.object({ name: z.string(), value: z.string() })).default([]),
  }),
);

export const md5Hex = (b: Uint8Array) => createHash('md5').update(b).digest('hex');

/**
 * Upload one image into a set (created if needed). Skips the upload if the
 * set already holds a file with the same checksum, so a retry is safe.
 */
export async function uploadScreenshot(
  http: AscHttp,
  input: { localizationId: string; displayType: string; fileName: string; md5: string },
  bytes: Uint8Array,
  doFetch: typeof fetch = fetch,
): Promise<{ changed: boolean; screenshotId: string }> {
  if (md5Hex(bytes) !== input.md5)
    throw appError(
      'INVALID_INPUT',
      `${input.fileName} changed after the plan was drafted. Draft it again.`,
    );
  const set = await ensureSet(http, input.localizationId, input.displayType);
  const same = set.shots.find((s) => s.checksum === input.md5 && s.state !== 'AWAITING_UPLOAD');
  if (same) return { changed: false, screenshotId: same.id };
  if (set.shots.length >= MAX_SHOTS_PER_SET)
    throw appError(
      'STORE_REJECTED',
      `${set.label} already has ${MAX_SHOTS_PER_SET} screenshots, the most Apple allows.`,
    );

  const created = parse(
    await http.post('/v1/appScreenshots', {
      data: {
        type: 'appScreenshots',
        attributes: { fileName: input.fileName, fileSize: bytes.byteLength },
        relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: set.id } } },
      },
    }),
  ).data[0];
  if (!created) throw appError('STORE_REJECTED', 'App Store Connect didn’t reserve the upload.');
  const ops = UploadOps.safeParse(created.attributes?.uploadOperations);
  if (!ops.success)
    throw appError('STORE_REJECTED', 'App Store Connect sent unexpected upload instructions.');
  for (const op of ops.data) {
    // The upload URLs are pre-signed by Apple; they get no Authorization header.
    let res: Response;
    try {
      res = await doFetch(op.url, {
        method: op.method,
        headers: Object.fromEntries(op.requestHeaders.map((h) => [h.name, h.value])),
        body: bytes.subarray(op.offset, op.offset + op.length),
        signal: AbortSignal.timeout(60_000),
        redirect: 'error',
      });
    } catch {
      throw appError('UNAVAILABLE', `Couldn’t upload ${input.fileName}. Retry the plan.`, true);
    }
    await res.body?.cancel();
    if (!res.ok)
      throw appError(
        'UNAVAILABLE',
        `Apple refused part of ${input.fileName}. Retry the plan.`,
        true,
      );
  }
  await http.patch(`/v1/appScreenshots/${encodeURIComponent(created.id)}`, {
    data: {
      type: 'appScreenshots',
      id: created.id,
      attributes: { uploaded: true, sourceFileChecksum: input.md5 },
    },
  });
  return { changed: true, screenshotId: created.id };
}

/**
 * Put a set in this order. Entries name an existing screenshot by id, or one
 * uploaded by this plan by its checksum. Anything added in App Store Connect
 * since the plan was drafted is kept, after the planned ones.
 */
export async function orderScreenshots(
  http: AscHttp,
  input: {
    localizationId: string;
    displayType: string;
    order: ({ id: string } | { md5: string })[];
  },
): Promise<{ changed: boolean }> {
  const set = await findSet(http, input.localizationId, input.displayType);
  if (!set)
    throw appError('NOT_FOUND', 'That screenshot set no longer exists. Draft the change again.');
  const wanted = input.order.flatMap((o) => {
    const hit =
      'id' in o
        ? set.shots.find((s) => s.id === o.id)
        : set.shots.find((s) => s.checksum === o.md5);
    // A screenshot deleted in App Store Connect since is simply left out.
    return hit ? [hit.id] : [];
  });
  const rest = set.shots.map((s) => s.id).filter((id) => !wanted.includes(id));
  const next = [...wanted, ...rest];
  if (next.join() === set.shots.map((s) => s.id).join()) return { changed: false };
  await http.patch(
    `/v1/appScreenshotSets/${encodeURIComponent(set.id)}/relationships/appScreenshots`,
    {
      data: next.map((id) => ({ type: 'appScreenshots', id })),
    },
  );
  return { changed: true };
}

/** Remove one screenshot. Already gone counts as done. */
export async function deleteScreenshot(
  http: AscHttp,
  input: { screenshotId: string },
): Promise<{ changed: boolean }> {
  if (!http.delete) throw appError('UNAVAILABLE', 'This connection can’t delete screenshots.');
  const gone = await http.delete(`/v1/appScreenshots/${encodeURIComponent(input.screenshotId)}`);
  return { changed: !gone.notFound };
}
