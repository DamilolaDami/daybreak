import { EDITABLE, findVersion, parse, q, str } from './release-shared';
import type { ReviewDetails, VersionTextField } from './release';
import type { AscHttp } from './subscriptions';

export interface ReleaseState {
  /** null = the version doesn't exist yet (the plan creates it). */
  version: {
    id: string;
    state: string;
    editable: boolean;
    buildId: string | null;
    releaseType: string | null;
    copyright: string | null;
    phased: boolean;
  } | null;
  /** Text in the requested locale; null when the version or locale doesn't exist yet. */
  text: Partial<Record<VersionTextField, string | null>> | null;
  review: Partial<Record<keyof ReviewDetails, string | boolean | null>> | null;
  /** A version currently being prepared with a different version string. */
  otherOpenVersion: string | null;
  submittedForReview: boolean;
  /** Whether any version was ever on the App Store. Apple refuses What’s New on the first one. */
  released: boolean;
}

/** The current state of one version, for diffing a release plan against. */
export async function readReleaseState(
  http: AscHttp,
  ascAppId: string,
  versionString: string,
  locale = 'en-US',
): Promise<ReleaseState> {
  const versions = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appStoreVersions`, {
        'filter[platform]': 'IOS',
        limit: 10,
      }),
    ),
  ).data;
  const open = versions.find(
    (v) =>
      EDITABLE.has(str(v, 'appStoreState') ?? '') ||
      ['WAITING_FOR_REVIEW', 'IN_REVIEW', 'PENDING_DEVELOPER_RELEASE'].includes(
        str(v, 'appStoreState') ?? '',
      ),
  );
  const v =
    versions.find((x) => str(x, 'versionString') === versionString) ??
    (await findVersion(http, ascAppId, versionString));
  const released = versions.some((x) =>
    [
      'READY_FOR_SALE',
      'READY_FOR_DISTRIBUTION',
      'REPLACED_WITH_NEW_VERSION',
      'REMOVED_FROM_SALE',
      'DEVELOPER_REMOVED_FROM_SALE',
    ].includes(str(x, 'appStoreState') ?? ''),
  );
  const otherOpenVersion =
    open && str(open, 'versionString') !== versionString ? str(open, 'versionString') : null;
  if (!v)
    return {
      version: null,
      text: null,
      review: null,
      otherOpenVersion,
      submittedForReview: false,
      released,
    };

  const full = parse(
    await http.get(
      q(`/v1/appStoreVersions/${v.id}`, {
        include:
          'build,appStoreVersionLocalizations,appStoreReviewDetail,appStoreVersionPhasedRelease',
        'limit[appStoreVersionLocalizations]': 50,
      }),
    ),
  );
  const inc = (type: string) => full.included.filter((r) => r.type === type);
  const loc = inc('appStoreVersionLocalizations').find((l) => str(l, 'locale') === locale);
  const review = inc('appStoreReviewDetails')[0];
  const state = str(v, 'appStoreState') ?? 'UNKNOWN';
  const fields: VersionTextField[] = [
    'description',
    'keywords',
    'promotionalText',
    'whatsNew',
    'supportUrl',
    'marketingUrl',
  ];
  const reviewKeys: (keyof ReviewDetails)[] = [
    'contactFirstName',
    'contactLastName',
    'contactPhone',
    'contactEmail',
    'demoAccountRequired',
    'demoAccountName',
    'notes',
  ];
  return {
    version: {
      id: v.id,
      state,
      editable: EDITABLE.has(state),
      buildId: inc('builds')[0]?.id ?? null,
      releaseType: str(v, 'releaseType'),
      copyright: str(v, 'copyright'),
      phased: inc('appStoreVersionPhasedReleases').length > 0,
    },
    text: loc ? Object.fromEntries(fields.map((f) => [f, str(loc, f)])) : null,
    review: review
      ? Object.fromEntries(
          reviewKeys.map((k) => [
            k,
            (review.attributes?.[k] as string | boolean | undefined) ?? null,
          ]),
        )
      : null,
    otherOpenVersion,
    released,
    submittedForReview: ['WAITING_FOR_REVIEW', 'IN_REVIEW', 'PENDING_DEVELOPER_RELEASE'].includes(
      state,
    ),
  };
}
