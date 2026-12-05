import { z } from 'zod';
import { appError } from '@daybreak/core';
import { findVersion, parse, q, str, type R } from './release-shared';
import type { AscHttp } from './subscriptions';

/**
 * Phased releases (7-day automatic rollout) for released versions. Reads find
 * the newest version with a phased release; the only write moves it between
 * ACTIVE, PAUSED and COMPLETE, and re-reads first so a retry is a no-op.
 */
export const PHASED_STATES = ['INACTIVE', 'ACTIVE', 'PAUSED', 'COMPLETE'] as const;
export type PhasedState = (typeof PHASED_STATES)[number];

/** Apple's schedule: share of automatic-update users by day of the phased release. */
const PERCENT_BY_DAY = [1, 2, 5, 10, 20, 50, 100];
export const phasedPercent = (state: PhasedState, day: number | null) =>
  state === 'COMPLETE' ? 100 : day ? (PERCENT_BY_DAY[Math.min(day, 7) - 1] ?? 0) : 0;

export interface PhasedRelease {
  phasedReleaseId: string;
  versionString: string;
  appStoreState: string;
  state: PhasedState;
  currentDayNumber: number | null;
  percent: number;
  startDate: string | null;
}

const State = z.enum(PHASED_STATES);
const RELEASED = ['READY_FOR_SALE', 'READY_FOR_DISTRIBUTION', 'PENDING_DEVELOPER_RELEASE'];

async function phasedOf(http: AscHttp, v: R): Promise<PhasedRelease | null> {
  const p = parse(
    await http.getOrNull(q(`/v1/appStoreVersions/${v.id}/appStoreVersionPhasedRelease`)),
  ).data[0];
  if (!p) return null;
  const state = State.safeParse(str(p, 'phasedReleaseState'));
  if (!state.success)
    throw appError('STORE_REJECTED', 'App Store Connect sent an unknown phased release state.');
  const day = p.attributes?.currentDayNumber;
  const currentDayNumber = typeof day === 'number' ? day : null;
  return {
    phasedReleaseId: p.id,
    versionString: str(v, 'versionString') ?? '',
    appStoreState: str(v, 'appStoreState') ?? '',
    state: state.data,
    currentDayNumber,
    percent: phasedPercent(state.data, currentDayNumber),
    startDate: str(p, 'startDate'),
  };
}

/** The newest released (or pending release) version's phased release, if any. */
export async function readPhasedRelease(
  http: AscHttp,
  ascAppId: string,
): Promise<PhasedRelease | null> {
  const versions = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appStoreVersions`, {
        'filter[platform]': 'IOS',
        limit: 10,
      }),
    ),
  ).data.filter((v) => RELEASED.includes(str(v, 'appStoreState') ?? ''));
  for (const v of versions) {
    const p = await phasedOf(http, v);
    if (p) return p;
  }
  return null;
}

/** Pause, resume or complete one version's phased release. */
export async function ensurePhasedReleaseState(
  http: AscHttp,
  ascAppId: string,
  input: { versionString: string; state: 'ACTIVE' | 'PAUSED' | 'COMPLETE' },
): Promise<{ changed: boolean; state: PhasedState }> {
  const v = await findVersion(http, ascAppId, input.versionString);
  if (!v) throw appError('NOT_FOUND', `Version ${input.versionString} isn’t in App Store Connect.`);
  const current = await phasedOf(http, v);
  if (!current)
    throw appError('NOT_FOUND', `Version ${input.versionString} has no phased release.`);
  if (current.state === input.state) return { changed: false, state: current.state };
  if (current.state === 'COMPLETE')
    throw appError('INVALID_INPUT', 'The phased release already finished; it can’t be changed.');
  if (current.state === 'INACTIVE')
    throw appError(
      'INVALID_INPUT',
      'The phased release hasn’t started; it starts when the version is released.',
    );
  await http.patch(`/v1/appStoreVersionPhasedReleases/${current.phasedReleaseId}`, {
    data: {
      type: 'appStoreVersionPhasedReleases',
      id: current.phasedReleaseId,
      attributes: { phasedReleaseState: input.state },
    },
  });
  return { changed: true, state: input.state };
}
