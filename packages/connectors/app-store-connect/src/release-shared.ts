import { z } from 'zod';
import { appError } from '@daybreak/core';
import { ASC_BASE } from './index';
import type { AscHttp } from './subscriptions';

/** Helpers shared by the release writes and reads. */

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
export type R = z.infer<typeof Res>;
export const parse = (b: unknown) => {
  const r = Doc.safeParse(b ?? { data: null });
  if (!r.success)
    throw appError('STORE_REJECTED', 'App Store Connect sent an unexpected response.');
  return {
    data: Array.isArray(r.data.data) ? r.data.data : r.data.data ? [r.data.data] : [],
    included: r.data.included ?? [],
  };
};
export const str = (r: R | undefined, k: string) =>
  typeof r?.attributes?.[k] === 'string' ? (r.attributes[k] as string) : null;
export const bool = (r: R | undefined, k: string) =>
  typeof r?.attributes?.[k] === 'boolean' ? (r.attributes[k] as boolean) : null;
export const rel = (r: R, k: string): string[] => {
  const d = (r.relationships?.[k] as { data?: unknown } | undefined)?.data;
  return (Array.isArray(d) ? d : d ? [d] : []).map((x) => (x as { id: string }).id);
};
export const q = (path: string, params: Record<string, string | number> = {}) => {
  const qs = Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${ASC_BASE}${path}${qs ? `?${qs}` : ''}`;
};
export const one = (type: string, id: string) => ({ data: { type, id } });

export const EDITABLE = new Set([
  'PREPARE_FOR_SUBMISSION',
  'DEVELOPER_REJECTED',
  'REJECTED',
  'METADATA_REJECTED',
  'INVALID_BINARY',
]);
export type ReleaseType = 'MANUAL' | 'AFTER_APPROVAL' | 'SCHEDULED';

export async function findVersion(
  http: AscHttp,
  ascAppId: string,
  versionString: string,
): Promise<R | null> {
  const d = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appStoreVersions`, {
        'filter[platform]': 'IOS',
        'filter[versionString]': versionString,
        limit: 5,
      }),
    ),
  );
  return d.data.find((v) => str(v, 'versionString') === versionString) ?? null;
}

export async function requireEditable(
  http: AscHttp,
  ascAppId: string,
  versionString: string,
): Promise<R> {
  const v = await findVersion(http, ascAppId, versionString);
  if (!v)
    throw appError(
      'NOT_FOUND',
      `Version ${versionString} doesn’t exist yet. Its create step must run first.`,
    );
  const state = str(v, 'appStoreState') ?? '';
  if (!EDITABLE.has(state))
    throw appError(
      'STORE_REJECTED',
      `Version ${versionString} is ${state.replaceAll('_', ' ').toLowerCase()} and can’t be edited now.`,
    );
  return v;
}
