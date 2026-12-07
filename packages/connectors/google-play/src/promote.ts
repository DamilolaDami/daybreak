import { appError } from '@daybreak/core';
import type { PlayHttp } from './subscriptions';
import {
  codes,
  discardEdit,
  edits,
  openEdit,
  readTrack,
  sameCodes,
  summarize,
  type PlayTrackRelease,
  type RawRelease,
} from './tracks';

/**
 * Release a bundle that's already uploaded (to internal testing) to the
 * production track: staged when the share is below 1, to everyone at 1.
 * An "ensure": a release with these version codes already rolling out or
 * completed is left alone. Refuses while another rollout is in progress or
 * halted, so it never silently replaces a release the user is watching.
 */
export async function releaseToProduction(
  http: PlayHttp,
  pkg: string,
  input: { versionCodes: string[]; userFraction: number; notes?: string },
): Promise<{ changed: boolean; release: PlayTrackRelease }> {
  if (!(input.userFraction > 0 && input.userFraction <= 1))
    throw appError('INVALID_INPUT', 'The rollout share must be above 0 and at most 1.');
  const editId = await openEdit(http, pkg);
  let committed = false;
  try {
    const releases = (await readTrack(http, pkg, editId, 'production')).releases ?? [];
    const mine = releases.find((r) => sameCodes(codes(r), input.versionCodes));
    if (mine && (mine.status === 'inProgress' || mine.status === 'completed'))
      return { changed: false, release: summarize(mine) };
    const busy = releases.find(
      (r) =>
        (r.status === 'inProgress' || r.status === 'halted') &&
        !sameCodes(codes(r), input.versionCodes),
    );
    if (busy) {
      const b = summarize(busy);
      throw appError(
        'INVALID_INPUT',
        `Version code ${b.versionCodes.join(', ')} is ${b.status === 'halted' ? 'halted' : `rolling out to ${Math.round((b.userFraction ?? 0) * 100)}%`} on production. Complete or halt it first, then apply this plan again.`,
      );
    }
    const staged = input.userFraction < 1;
    const next: RawRelease = {
      versionCodes: input.versionCodes,
      status: staged ? 'inProgress' : 'completed',
      ...(staged ? { userFraction: input.userFraction } : {}),
      ...(input.notes ? { releaseNotes: [{ language: 'en-US', text: input.notes }] } : {}),
    };
    // Keep what Play returned (the live release, drafts) minus a draft of this
    // bundle. A full release replaces the live one: a track holds one completed.
    const kept = releases.filter(
      (r) => !sameCodes(codes(r), input.versionCodes) && (staged || r.status !== 'completed'),
    );
    const put = await http.writeJson('PUT', `${edits(pkg)}/${editId}/tracks/production`, pkg, {
      track: 'production',
      releases: [...kept, next],
    });
    if (!put.ok) throw appError('STORE_REJECTED', 'Google Play rejected the production release.');
    const commit = await http.writeJson('POST', `${edits(pkg)}/${editId}:commit`, pkg, {});
    if (!commit.ok) throw appError('STORE_REJECTED', 'Google Play could not save the release.');
    committed = true;
    return { changed: true, release: summarize(next) };
  } finally {
    if (!committed) await discardEdit(http, pkg, editId);
  }
}
