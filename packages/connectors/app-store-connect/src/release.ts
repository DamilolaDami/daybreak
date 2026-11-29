import { appError } from '@daybreak/core';
import { attachBuild } from './builds';
import {
  EDITABLE,
  findVersion,
  one,
  parse,
  q,
  rel,
  requireEditable,
  str,
  type ReleaseType,
} from './release-shared';
import type { AscHttp } from './subscriptions';

/**
 * From "new version" to "Submitted for Review", grounded in Apple's OpenAPI
 * spec (v4.6). Steps find the version by its version string when they run,
 * so one plan can create a version and then fill and submit it. Every step
 * is idempotent and refuses to overwrite something changed in the meantime.
 */

export type { ReleaseType } from './release-shared';

// ── Steps ─────────────────────────────────────────────────────────────

/** Create the next App Store version (Apple copies the previous listing and screenshots into it). */
export async function ensureVersion(
  http: AscHttp,
  ascAppId: string,
  input: { versionString: string; releaseType?: ReleaseType; copyright?: string },
): Promise<{ versionId: string; created: boolean }> {
  const existing = await findVersion(http, ascAppId, input.versionString);
  if (existing) return { versionId: existing.id, created: false };
  const v = parse(
    await http.post('/v1/appStoreVersions', {
      data: {
        type: 'appStoreVersions',
        attributes: {
          platform: 'IOS',
          versionString: input.versionString,
          ...(input.releaseType ? { releaseType: input.releaseType } : {}),
          ...(input.copyright ? { copyright: input.copyright } : {}),
        },
        relationships: { app: one('apps', ascAppId) },
      },
    }),
  ).data[0];
  if (!v) throw appError('STORE_REJECTED', 'App Store Connect didn’t return the new version.');
  return { versionId: v.id, created: true };
}

/** Release type, copyright and phased release for the version. */
export async function setReleaseOptions(
  http: AscHttp,
  ascAppId: string,
  input: { versionString: string; releaseType?: ReleaseType; copyright?: string; phased?: boolean },
): Promise<{ changed: boolean }> {
  const v = await requireEditable(http, ascAppId, input.versionString);
  const attrs: Record<string, unknown> = {};
  if (input.releaseType && str(v, 'releaseType') !== input.releaseType)
    attrs.releaseType = input.releaseType;
  if (input.copyright !== undefined && str(v, 'copyright') !== input.copyright)
    attrs.copyright = input.copyright;
  let changed = false;
  if (Object.keys(attrs).length) {
    await http.patch(`/v1/appStoreVersions/${v.id}`, {
      data: { type: 'appStoreVersions', id: v.id, attributes: attrs },
    });
    changed = true;
  }
  if (input.phased) {
    const phased = parse(
      await http.getOrNull(q(`/v1/appStoreVersions/${v.id}/appStoreVersionPhasedRelease`)),
    ).data[0];
    if (!phased) {
      await http.post('/v1/appStoreVersionPhasedReleases', {
        data: {
          type: 'appStoreVersionPhasedReleases',
          attributes: { phasedReleaseState: 'INACTIVE' },
          relationships: { appStoreVersion: one('appStoreVersions', v.id) },
        },
      });
      changed = true;
    }
  }
  return { changed };
}

export interface ReviewDetails {
  contactFirstName?: string;
  contactLastName?: string;
  contactPhone?: string;
  contactEmail?: string;
  demoAccountRequired?: boolean;
  demoAccountName?: string;
  demoAccountPassword?: string;
  notes?: string;
}

/** App Review information: who Apple contacts, demo sign-in and notes. Only given fields change. */
export async function ensureReviewDetails(
  http: AscHttp,
  ascAppId: string,
  input: { versionString: string; details: ReviewDetails },
): Promise<{ changed: boolean }> {
  const v = await requireEditable(http, ascAppId, input.versionString);
  const current = parse(
    await http.getOrNull(q(`/v1/appStoreVersions/${v.id}/appStoreReviewDetail`)),
  ).data[0];
  const wanted = Object.fromEntries(
    Object.entries(input.details).filter(([, val]) => val !== undefined),
  );
  const diff = current
    ? Object.fromEntries(
        Object.entries(wanted).filter(([k, val]) => current.attributes?.[k] !== val),
      )
    : wanted;
  if (Object.keys(diff).length === 0) return { changed: false };
  if (current) {
    await http.patch(`/v1/appStoreReviewDetails/${current.id}`, {
      data: { type: 'appStoreReviewDetails', id: current.id, attributes: diff },
    });
  } else {
    await http.post('/v1/appStoreReviewDetails', {
      data: {
        type: 'appStoreReviewDetails',
        attributes: diff,
        relationships: { appStoreVersion: one('appStoreVersions', v.id) },
      },
    });
  }
  return { changed: true };
}

export type VersionTextField =
  'description' | 'keywords' | 'promotionalText' | 'whatsNew' | 'supportUrl' | 'marketingUrl';

/** One listing text on a version (found by version string), creating the locale if needed. */
export async function setVersionText(
  http: AscHttp,
  ascAppId: string,
  input: {
    versionString: string;
    locale: string;
    field: VersionTextField;
    before: string | null;
    after: string;
  },
): Promise<{ changed: boolean }> {
  const v = await findVersion(http, ascAppId, input.versionString);
  if (!v) throw appError('NOT_FOUND', `Version ${input.versionString} doesn’t exist yet.`);
  const state = str(v, 'appStoreState') ?? '';
  if (input.field !== 'promotionalText' && !EDITABLE.has(state)) {
    throw appError('STORE_REJECTED', `Version ${input.versionString} can’t be edited now.`);
  }
  const locs = parse(
    await http.get(q(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`, { limit: 50 })),
  ).data;
  const loc = locs.find((l) => str(l, 'locale') === input.locale);
  const now = str(loc, input.field) ?? '';
  if (now === input.after) return { changed: false };
  // A brand-new version starts with the previous version's text, so "before"
  // can only be compared when the plan saw this same version.
  if (input.before !== null && now !== input.before) {
    throw appError(
      'STORE_REJECTED',
      'This text changed in App Store Connect after the plan was drafted, so Daybreak left it.',
    );
  }
  if (loc) {
    await http.patch(`/v1/appStoreVersionLocalizations/${loc.id}`, {
      data: {
        type: 'appStoreVersionLocalizations',
        id: loc.id,
        attributes: { [input.field]: input.after },
      },
    });
  } else {
    await http.post('/v1/appStoreVersionLocalizations', {
      data: {
        type: 'appStoreVersionLocalizations',
        attributes: { locale: input.locale, [input.field]: input.after },
        relationships: { appStoreVersion: one('appStoreVersions', v.id) },
      },
    });
  }
  return { changed: true };
}

/** Attach a build to the version found by its version string. */
export async function attachBuildToVersion(
  http: AscHttp,
  ascAppId: string,
  input: { versionString: string; buildId: string; expectedCurrentBuildId: string | null },
): Promise<{ changed: boolean }> {
  const v = await requireEditable(http, ascAppId, input.versionString);
  return attachBuild(http, {
    versionId: v.id,
    buildId: input.buildId,
    expectedCurrentBuildId: input.expectedCurrentBuildId,
  });
}

const ACTIVE = ['READY_FOR_REVIEW', 'WAITING_FOR_REVIEW', 'IN_REVIEW', 'UNRESOLVED_ISSUES'];

/**
 * Submit the version for App Review: reuse an open (unsubmitted) submission or
 * create one, add the version, then submit. A version already waiting or in
 * review is left alone.
 */
export async function submitForReview(
  http: AscHttp,
  ascAppId: string,
  input: { versionString: string },
): Promise<{ changed: boolean; submissionId: string }> {
  const v = await requireEditable(http, ascAppId, input.versionString);
  const subs = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/reviewSubmissions`, {
        'filter[platform]': 'IOS',
        'filter[state]': ACTIVE.join(','),
        include: 'appStoreVersionForReview',
      }),
    ),
  ).data;
  const inReview = subs.find(
    (s) =>
      ['WAITING_FOR_REVIEW', 'IN_REVIEW'].includes(str(s, 'state') ?? '') &&
      rel(s, 'appStoreVersionForReview').includes(v.id),
  );
  if (inReview) return { changed: false, submissionId: inReview.id };

  let draft = subs.find((s) => str(s, 'state') === 'READY_FOR_REVIEW');
  if (!draft) {
    draft = parse(
      await http.post('/v1/reviewSubmissions', {
        data: {
          type: 'reviewSubmissions',
          attributes: { platform: 'IOS' },
          relationships: { app: one('apps', ascAppId) },
        },
      }),
    ).data[0];
    if (!draft)
      throw appError('STORE_REJECTED', 'App Store Connect didn’t create a review submission.');
  }
  if (!rel(draft, 'appStoreVersionForReview').includes(v.id)) {
    await http.post('/v1/reviewSubmissionItems', {
      data: {
        type: 'reviewSubmissionItems',
        relationships: {
          reviewSubmission: one('reviewSubmissions', draft.id),
          appStoreVersion: one('appStoreVersions', v.id),
        },
      },
    });
  }
  await http.patch(`/v1/reviewSubmissions/${draft.id}`, {
    data: { type: 'reviewSubmissions', id: draft.id, attributes: { submitted: true } },
  });
  return { changed: true, submissionId: draft.id };
}
