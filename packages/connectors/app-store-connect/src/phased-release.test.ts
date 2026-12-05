import { describe, expect, it } from 'vitest';
import { ensurePhasedReleaseState, phasedPercent, readPhasedRelease } from './phased-release';
import type { AscHttp } from './subscriptions';

const VERSIONS = '/v1/apps/app1/appStoreVersions';
const version = (id: string, versionString: string, appStoreState: string) => ({
  type: 'appStoreVersions',
  id,
  attributes: { versionString, appStoreState },
});
const phased = (state: string, day: number | null) => ({
  data: {
    type: 'appStoreVersionPhasedReleases',
    id: 'pr1',
    attributes: { phasedReleaseState: state, currentDayNumber: day, startDate: '2026-12-01' },
  },
});

function fake(phase: unknown) {
  const writes: { path: string; doc: unknown }[] = [];
  const routes: Record<string, unknown> = {
    [VERSIONS]: {
      data: [
        version('v3', '3.0', 'PREPARE_FOR_SUBMISSION'),
        version('v2', '2.9.0', 'READY_FOR_SALE'),
      ],
    },
    '/v1/appStoreVersions/v2/appStoreVersionPhasedRelease': phase,
  };
  const http: AscHttp = {
    get: async (u) => routes[new URL(u).pathname],
    getOrNull: async (u) => routes[new URL(u).pathname] ?? null,
    post: async () => {
      throw new Error('unexpected POST');
    },
    patch: async (path, doc) => (writes.push({ path, doc }), { data: null }),
  };
  return { http, writes };
}

describe('phased releases', () => {
  it('reads the released version’s phased release with Apple’s daily percentages', async () => {
    const { http } = fake(phased('ACTIVE', 3));
    expect(await readPhasedRelease(http, 'app1')).toEqual({
      phasedReleaseId: 'pr1',
      versionString: '2.9.0',
      appStoreState: 'READY_FOR_SALE',
      state: 'ACTIVE',
      currentDayNumber: 3,
      percent: 5,
      startDate: '2026-12-01',
    });
    expect(phasedPercent('ACTIVE', 7)).toBe(100);
    expect(phasedPercent('COMPLETE', 2)).toBe(100);
    expect(await readPhasedRelease(fake(null).http, 'app1')).toBeNull();
  });

  it('pauses once and is a no-op when already paused', async () => {
    const active = fake(phased('ACTIVE', 3));
    expect(
      await ensurePhasedReleaseState(active.http, 'app1', {
        versionString: '2.9.0',
        state: 'PAUSED',
      }),
    ).toEqual({ changed: true, state: 'PAUSED' });
    expect(active.writes).toEqual([
      {
        path: '/v1/appStoreVersionPhasedReleases/pr1',
        doc: {
          data: {
            type: 'appStoreVersionPhasedReleases',
            id: 'pr1',
            attributes: { phasedReleaseState: 'PAUSED' },
          },
        },
      },
    ]);
    const paused = fake(phased('PAUSED', 3));
    expect(
      await ensurePhasedReleaseState(paused.http, 'app1', {
        versionString: '2.9.0',
        state: 'PAUSED',
      }),
    ).toEqual({ changed: false, state: 'PAUSED' });
    expect(paused.writes).toHaveLength(0);
  });

  it('refuses to change a finished phased release', async () => {
    const done = fake(phased('COMPLETE', 7));
    await expect(
      ensurePhasedReleaseState(done.http, 'app1', { versionString: '2.9.0', state: 'PAUSED' }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(done.writes).toHaveLength(0);
  });
});
