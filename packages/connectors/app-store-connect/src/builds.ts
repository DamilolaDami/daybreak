import { z } from 'zod';
import { appError } from '@daybreak/core';
import { ASC_BASE } from './index';
import { imageUrl } from './listing';
import type { AscHttp } from './subscriptions';

/**
 * Builds and TestFlight, grounded in Apple's OpenAPI spec (v4.6). Reads are
 * plain; every write is idempotent (does nothing if already done) and
 * stale-safe (refuses if App Store Connect changed since the plan was drafted).
 */

export interface AscBuild {
  id: string;
  /** CFBundleVersion, e.g. "118". */
  buildNumber: string;
  /** CFBundleShortVersionString, e.g. "2.0.0". */
  version: string | null;
  uploadedAt: number | null;
  expiresAt: number | null;
  expired: boolean;
  processingState: string;
  /** null = export compliance not answered yet. */
  usesNonExemptEncryption: boolean | null;
  iconUrl: string | null;
  internalState: string | null;
  externalState: string | null;
  betaReviewState: string | null;
  betaGroupIds: string[];
  /** App Store version this build is attached to, if any. */
  appStoreVersionId: string | null;
  whatToTest: string | null;
}

export interface AscBetaGroup {
  id: string;
  name: string;
  internal: boolean;
  hasAccessToAllBuilds: boolean;
  publicLink: string | null;
  testers: number | null;
}

const Res = z.object({
  type: z.string(),
  id: z.string(),
  attributes: z.record(z.string(), z.unknown()).optional(),
  relationships: z.record(z.string(), z.unknown()).optional(),
});
const Doc = z.object({
  data: z.union([Res, z.array(Res), z.null()]),
  included: z.array(Res).optional(),
  meta: z.object({ paging: z.object({ total: z.number().optional() }).optional() }).optional(),
});
type R = z.infer<typeof Res>;
const parse = (b: unknown) => {
  const r = Doc.safeParse(b);
  if (!r.success)
    throw appError('STORE_REJECTED', 'App Store Connect sent an unexpected response.');
  return {
    data: Array.isArray(r.data.data) ? r.data.data : r.data.data ? [r.data.data] : [],
    included: r.data.included ?? [],
    total: r.data.meta?.paging?.total ?? null,
  };
};
const str = (r: R | undefined, k: string) =>
  typeof r?.attributes?.[k] === 'string' ? (r.attributes[k] as string) : null;
const bool = (r: R | undefined, k: string) =>
  typeof r?.attributes?.[k] === 'boolean' ? (r.attributes[k] as boolean) : null;
const rel = (r: R, k: string): string[] => {
  const d = (r.relationships?.[k] as { data?: unknown } | undefined)?.data;
  return (Array.isArray(d) ? d : d ? [d] : []).map((x) => (x as { id: string }).id);
};
const q = (path: string, params: Record<string, string | number>) =>
  `${ASC_BASE}${path}?${Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&')}`;
const ms = (s: string | null) => (s ? Date.parse(s) : null);
const one = (type: string, id: string) => ({ data: { type, id } });

// ── Read ──────────────────────────────────────────────────────────────

export async function readBuilds(
  http: AscHttp,
  ascAppId: string,
  limit = 25,
  locale = 'en-US',
): Promise<AscBuild[]> {
  const d = parse(
    await http.get(
      q('/v1/builds', {
        'filter[app]': ascAppId,
        sort: '-uploadedDate',
        limit,
        include:
          'preReleaseVersion,buildBetaDetail,betaGroups,appStoreVersion,betaBuildLocalizations,betaAppReviewSubmission',
        'limit[betaGroups]': 50,
        'limit[betaBuildLocalizations]': 20,
      }),
    ),
  );
  const inc = (type: string, id: string | undefined) =>
    d.included.find((r) => r.type === type && r.id === id);
  return d.data.map((b) => {
    const detail = inc('buildBetaDetails', rel(b, 'buildBetaDetail')[0]);
    const locs = rel(b, 'betaBuildLocalizations').map((id) => inc('betaBuildLocalizations', id));
    const loc = locs.find((l) => str(l, 'locale') === locale) ?? locs[0];
    const review = inc('betaAppReviewSubmissions', rel(b, 'betaAppReviewSubmission')[0]);
    return {
      id: b.id,
      buildNumber: str(b, 'version') ?? '',
      version: str(inc('preReleaseVersions', rel(b, 'preReleaseVersion')[0]), 'version'),
      uploadedAt: ms(str(b, 'uploadedDate')),
      expiresAt: ms(str(b, 'expirationDate')),
      expired: bool(b, 'expired') ?? false,
      processingState: str(b, 'processingState') ?? 'UNKNOWN',
      usesNonExemptEncryption: bool(b, 'usesNonExemptEncryption'),
      iconUrl: imageUrl(b.attributes?.iconAssetToken, 128)?.url ?? null,
      internalState: str(detail, 'internalBuildState'),
      externalState: str(detail, 'externalBuildState'),
      betaReviewState: str(review, 'betaReviewState'),
      betaGroupIds: rel(b, 'betaGroups'),
      appStoreVersionId: rel(b, 'appStoreVersion')[0] ?? null,
      whatToTest: str(loc, 'whatsNew'),
    };
  });
}

export async function readBetaGroups(http: AscHttp, ascAppId: string): Promise<AscBetaGroup[]> {
  const d = parse(
    await http.get(q(`/v1/apps/${encodeURIComponent(ascAppId)}/betaGroups`, { limit: 50 })),
  );
  const groups: AscBetaGroup[] = [];
  for (const g of d.data) {
    const testers = parse(
      await http.get(q(`/v1/betaGroups/${g.id}/betaTesters`, { limit: 1 })),
    ).total;
    groups.push({
      id: g.id,
      name: str(g, 'name') ?? 'Group',
      internal: bool(g, 'isInternalGroup') ?? false,
      hasAccessToAllBuilds: bool(g, 'hasAccessToAllBuilds') ?? false,
      publicLink: bool(g, 'publicLinkEnabled') ? str(g, 'publicLink') : null,
      testers,
    });
  }
  return groups.sort(
    (a, b) => Number(b.internal) - Number(a.internal) || a.name.localeCompare(b.name),
  );
}

async function getBuild(http: AscHttp, buildId: string): Promise<R> {
  const b = parse(
    await http.get(
      q(`/v1/builds/${encodeURIComponent(buildId)}`, {
        include: 'betaAppReviewSubmission,betaGroups',
        'limit[betaGroups]': 50,
      }),
    ),
  ).data[0];
  if (!b) throw appError('NOT_FOUND', 'That build no longer exists.');
  return b;
}

// ── Writes (plan executors) ───────────────────────────────────────────

/** Attach a build to an App Store version (the one being prepared). */
export async function attachBuild(
  http: AscHttp,
  input: { versionId: string; buildId: string; expectedCurrentBuildId: string | null },
): Promise<{ changed: boolean }> {
  const current =
    parse(
      (await http.getOrNull(
        q(`/v1/appStoreVersions/${encodeURIComponent(input.versionId)}/build`, {
          'fields[builds]': 'version',
        }),
      )) ?? { data: null },
    ).data[0]?.id ?? null;
  if (current === input.buildId) return { changed: false };
  if (current !== input.expectedCurrentBuildId) {
    throw appError(
      'STORE_REJECTED',
      'A different build was attached in App Store Connect after the plan was drafted, so Daybreak left it. Draft the change again.',
    );
  }
  await http.patch(
    `/v1/appStoreVersions/${encodeURIComponent(input.versionId)}/relationships/build`,
    one('builds', input.buildId),
  );
  return { changed: true };
}

/** Answer export compliance ("does the app use non-exempt encryption?"). */
export async function setExportCompliance(
  http: AscHttp,
  input: { buildId: string; usesNonExemptEncryption: boolean },
): Promise<{ changed: boolean }> {
  const b = await getBuild(http, input.buildId);
  const now = bool(b, 'usesNonExemptEncryption');
  if (now === input.usesNonExemptEncryption) return { changed: false };
  if (now !== null)
    throw appError('STORE_REJECTED', 'Export compliance was already answered for this build.');
  await http.patch(`/v1/builds/${encodeURIComponent(input.buildId)}`, {
    data: {
      type: 'builds',
      id: input.buildId,
      attributes: { usesNonExemptEncryption: input.usesNonExemptEncryption },
    },
  });
  return { changed: true };
}

/** Give a TestFlight group access to a build. */
export async function addBuildToGroup(
  http: AscHttp,
  input: { groupId: string; buildId: string },
): Promise<{ changed: boolean }> {
  const b = await getBuild(http, input.buildId);
  if (rel(b, 'betaGroups').includes(input.groupId)) return { changed: false };
  await http.post(`/v1/betaGroups/${encodeURIComponent(input.groupId)}/relationships/builds`, {
    data: [{ type: 'builds', id: input.buildId }],
  });
  return { changed: true };
}

/** Set "What to Test" for a build in one locale. */
export async function setWhatToTest(
  http: AscHttp,
  input: { buildId: string; locale: string; before: string | null; after: string },
): Promise<{ changed: boolean }> {
  const locs = parse(
    await http.get(
      q(`/v1/builds/${encodeURIComponent(input.buildId)}/betaBuildLocalizations`, { limit: 50 }),
    ),
  ).data;
  const loc = locs.find((l) => str(l, 'locale') === input.locale);
  const now = str(loc, 'whatsNew') ?? '';
  if (now === input.after) return { changed: false };
  if (now !== (input.before ?? '')) {
    throw appError(
      'STORE_REJECTED',
      '“What to Test” changed in App Store Connect after the plan was drafted, so Daybreak left it.',
    );
  }
  if (loc) {
    await http.patch(`/v1/betaBuildLocalizations/${encodeURIComponent(loc.id)}`, {
      data: { type: 'betaBuildLocalizations', id: loc.id, attributes: { whatsNew: input.after } },
    });
  } else {
    await http.post('/v1/betaBuildLocalizations', {
      data: {
        type: 'betaBuildLocalizations',
        attributes: { whatsNew: input.after, locale: input.locale },
        relationships: { build: one('builds', input.buildId) },
      },
    });
  }
  return { changed: true };
}

/** Submit a build for TestFlight beta review (needed for external groups). */
export async function submitBetaReview(
  http: AscHttp,
  input: { buildId: string },
): Promise<{ changed: boolean }> {
  const b = await getBuild(http, input.buildId);
  if (rel(b, 'betaAppReviewSubmission').length) return { changed: false };
  await http.post('/v1/betaAppReviewSubmissions', {
    data: {
      type: 'betaAppReviewSubmissions',
      relationships: { build: one('builds', input.buildId) },
    },
  });
  return { changed: true };
}

/** The App Store version being prepared (if any) and the build attached to it. */
export async function readNextVersion(
  http: AscHttp,
  ascAppId: string,
): Promise<{
  id: string;
  versionString: string;
  state: string;
  editable: boolean;
  buildId: string | null;
} | null> {
  const versions = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appStoreVersions`, {
        'filter[platform]': 'IOS',
        limit: 10,
      }),
    ),
  ).data;
  const next = versions.find(
    (v) =>
      ![
        'READY_FOR_SALE',
        'READY_FOR_DISTRIBUTION',
        'REPLACED_WITH_NEW_VERSION',
        'REMOVED_FROM_SALE',
        'DEVELOPER_REMOVED_FROM_SALE',
      ].includes(str(v, 'appStoreState') ?? ''),
  );
  if (!next) return null;
  const state = str(next, 'appStoreState') ?? 'UNKNOWN';
  const build = parse(
    (await http.getOrNull(
      q(`/v1/appStoreVersions/${next.id}/build`, { 'fields[builds]': 'version' }),
    )) ?? { data: null },
  ).data[0];
  return {
    id: next.id,
    versionString: str(next, 'versionString') ?? '',
    state,
    editable: [
      'PREPARE_FOR_SUBMISSION',
      'DEVELOPER_REJECTED',
      'REJECTED',
      'METADATA_REJECTED',
      'INVALID_BINARY',
    ].includes(state),
    buildId: build?.id ?? null,
  };
}
