import { parse, q, rel, str } from './release-shared';
import type { AscHttp } from './subscriptions';

/** Mirrors StoreStatusRead in contracts; the worker validates it on arrival. */
export interface AscStoreStatus {
  builds: {
    id: string;
    version: string | null;
    buildNumber: string;
    processingState: string;
    uploadedAt: number | null;
  }[];
  versions: { id: string; versionString: string; state: string }[];
}

const ms = (s: string | null) => {
  const t = s ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? t : null;
};

/**
 * The few fields the status watcher compares: recent builds' processing state
 * and each recent version's App Review state. Two small reads, sparse fields,
 * so polling every few minutes stays well inside Apple's rate limit.
 */
export async function readStoreStatus(http: AscHttp, ascAppId: string): Promise<AscStoreStatus> {
  const [builds, versions] = await Promise.all([
    http.get(
      q('/v1/builds', {
        'filter[app]': ascAppId,
        sort: '-uploadedDate',
        limit: 10,
        'fields[builds]': 'version,processingState,uploadedDate,preReleaseVersion',
        include: 'preReleaseVersion',
        'fields[preReleaseVersions]': 'version',
      }),
    ),
    http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appStoreVersions`, {
        'filter[platform]': 'IOS',
        limit: 10,
        'fields[appStoreVersions]': 'versionString,appStoreState',
      }),
    ),
  ]);
  const b = parse(builds);
  const pre = (id: string | undefined) =>
    b.included.find((r) => r.type === 'preReleaseVersions' && r.id === id);
  return {
    builds: b.data.map((r) => ({
      id: r.id,
      version: str(pre(rel(r, 'preReleaseVersion')[0]), 'version'),
      buildNumber: str(r, 'version') ?? '',
      processingState: str(r, 'processingState') ?? 'UNKNOWN',
      uploadedAt: ms(str(r, 'uploadedDate')),
    })),
    versions: parse(versions).data.map((r) => ({
      id: r.id,
      versionString: str(r, 'versionString') ?? '',
      state: str(r, 'appStoreState') ?? 'UNKNOWN',
    })),
  };
}
