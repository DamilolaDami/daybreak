import { z } from 'zod';
import { appError } from '@daybreak/core';
import { PLAY_BASE } from './index';
import type { PlayHttp } from './subscriptions';

/**
 * Staged rollouts on a Play track, through the Edits API: every read or
 * write happens inside a short-lived edit. Reads delete their edit; a write
 * commits it only when something actually changes.
 */
export type PlayReleaseStatus = 'draft' | 'inProgress' | 'halted' | 'completed';

export interface PlayTrackRelease {
  name: string | null;
  versionCodes: string[];
  status: PlayReleaseStatus;
  /** Share of users for a staged rollout (0–1), or null when not staged. */
  userFraction: number | null;
}

const Release = z.object({
  name: z.string().optional(),
  versionCodes: z.array(z.union([z.string(), z.number()])).optional(),
  status: z.enum(['draft', 'inProgress', 'halted', 'completed', 'statusUnspecified']).optional(),
  userFraction: z.number().optional(),
  releaseNotes: z.unknown().optional(),
  countryTargeting: z.unknown().optional(),
  inAppUpdatePriority: z.number().optional(),
});
export type RawRelease = z.infer<typeof Release>;
const Track = z.object({ track: z.string(), releases: z.array(Release).optional() });
const Edit = z.object({ id: z.string() });

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw appError('STORE_REJECTED', 'Google Play sent an unexpected response.');
  return r.data;
}

export const edits = (pkg: string) => `${PLAY_BASE}/applications/${encodeURIComponent(pkg)}/edits`;
export const codes = (r: RawRelease) => (r.versionCodes ?? []).map(String);
export const sameCodes = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');

export function summarize(r: RawRelease): PlayTrackRelease {
  return {
    name: r.name ?? null,
    versionCodes: codes(r),
    status: r.status && r.status !== 'statusUnspecified' ? r.status : 'draft',
    userFraction: r.userFraction ?? null,
  };
}

/** Open a Play edit; reads delete it, writes commit it. */
export async function openEdit(http: PlayHttp, pkg: string): Promise<string> {
  const res = await http.writeJson('POST', edits(pkg), pkg, {});
  if (!res.ok) throw appError('STORE_REJECTED', 'Google Play could not open an edit.');
  return parse(Edit, res.body).id;
}

export async function discardEdit(http: PlayHttp, pkg: string, editId: string) {
  // Best effort: an abandoned edit expires on its own.
  await http.writeJson('DELETE', `${edits(pkg)}/${editId}`, pkg, null).catch(() => undefined);
}

export async function readTrack(http: PlayHttp, pkg: string, editId: string, track: string) {
  return parse(
    Track,
    await http.get(`${edits(pkg)}/${editId}/tracks/${encodeURIComponent(track)}`, pkg),
  );
}

/** Releases on one track (default production), newest first as Play lists them. */
export async function readPlayTrack(
  http: PlayHttp,
  pkg: string,
  track = 'production',
): Promise<PlayTrackRelease[]> {
  const editId = await openEdit(http, pkg);
  try {
    return (await readTrack(http, pkg, editId, track)).releases?.map(summarize) ?? [];
  } finally {
    await discardEdit(http, pkg, editId);
  }
}

export type PlayRolloutTarget =
  { status: 'halted' } | { status: 'inProgress'; userFraction: number } | { status: 'completed' };

/**
 * Halt, resume, change the share of, or complete one staged release,
 * identified by its version codes. Other releases on the track are sent back
 * exactly as Play returned them.
 */
export async function ensurePlayRollout(
  http: PlayHttp,
  pkg: string,
  input: { track: string; versionCodes: string[]; target: PlayRolloutTarget },
): Promise<{ changed: boolean; release: PlayTrackRelease }> {
  const { target } = input;
  if (target.status === 'inProgress' && !(target.userFraction > 0 && target.userFraction < 1))
    throw appError('INVALID_INPUT', 'A staged rollout share must be between 0 and 1.');
  const editId = await openEdit(http, pkg);
  let committed = false;
  try {
    const t = await readTrack(http, pkg, editId, input.track);
    const releases = t.releases ?? [];
    const i = releases.findIndex((r) => sameCodes(codes(r), input.versionCodes));
    const current = releases[i];
    if (!current)
      throw appError(
        'NOT_FOUND',
        `No release with version codes ${input.versionCodes.join(', ')} on the ${input.track} track.`,
      );
    const now = summarize(current);
    if (now.status === 'completed' || now.status === 'draft')
      throw appError('INVALID_INPUT', `That release is ${now.status}; it isn’t a staged rollout.`);
    const same =
      now.status === target.status &&
      (target.status !== 'inProgress' || now.userFraction === target.userFraction);
    if (same) return { changed: false, release: now };

    // A completed release must not carry a staged share.
    const rest: RawRelease = { ...current };
    delete rest.userFraction;
    const next: RawRelease =
      target.status === 'completed'
        ? { ...rest, status: 'completed' }
        : target.status === 'halted'
          ? { ...rest, status: 'halted', userFraction: current.userFraction ?? 0 }
          : { ...rest, status: 'inProgress', userFraction: target.userFraction };
    const updated = releases.map((r, j) => (j === i ? next : r));
    const put = await http.writeJson(
      'PUT',
      `${edits(pkg)}/${editId}/tracks/${encodeURIComponent(input.track)}`,
      pkg,
      { track: input.track, releases: updated },
    );
    if (!put.ok) throw appError('STORE_REJECTED', 'Google Play rejected the track update.');
    const commit = await http.writeJson('POST', `${edits(pkg)}/${editId}:commit`, pkg, {});
    if (!commit.ok) throw appError('STORE_REJECTED', 'Google Play could not save the change.');
    committed = true;
    return { changed: true, release: summarize(next) };
  } finally {
    if (!committed) await discardEdit(http, pkg, editId);
  }
}
