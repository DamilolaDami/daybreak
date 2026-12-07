import { describe, expect, it } from 'vitest';
import type { PlayHttp } from './subscriptions';
import { releaseToProduction } from './promote';
import { ensurePlayRollout, readPlayTrack } from './tracks';

const PKG = 'com.example.app';

/** Play's Edits API: edits hold a copy of the track until committed. */
function fakeEdits(releases: Record<string, unknown>[]) {
  let live = structuredClone(releases);
  const open = new Map<string, Record<string, unknown>[]>();
  let seq = 0;
  const log: string[] = [];
  const http: PlayHttp = {
    async get(u) {
      const m = new URL(u).pathname.match(/edits\/([^/]+)\/tracks\/([^/]+)$/);
      const edit = m?.[1] ? open.get(m[1]) : undefined;
      if (!edit) throw new Error(`unexpected GET ${u}`);
      return { track: m?.[2], releases: edit };
    },
    async writeJson(method, u, _pkg, body) {
      const path = new URL(u).pathname;
      log.push(`${method} ${path.replace(/^.*\/edits/, '/edits')}`);
      if (method === 'POST' && path.endsWith('/edits')) {
        const id = `e${++seq}`;
        open.set(id, structuredClone(live));
        return { ok: true, body: { id } };
      }
      let m;
      if (method === 'PUT' && (m = path.match(/edits\/([^/]+)\/tracks\//))) {
        open.set(m[1] ?? '', (body as { releases: Record<string, unknown>[] }).releases);
        return { ok: true, body };
      }
      if (method === 'POST' && (m = path.match(/edits\/([^/:]+):commit$/))) {
        live = open.get(m[1] ?? '') ?? live;
        open.delete(m[1] ?? '');
        return { ok: true, body: {} };
      }
      if (method === 'DELETE' && (m = path.match(/edits\/([^/]+)$/))) {
        open.delete(m[1] ?? '');
        return { ok: true, body: null };
      }
      throw new Error(`unexpected ${method} ${path}`);
    },
  };
  return { http, live: () => live, open, log };
}

const releases = [
  {
    name: '2.9.0',
    versionCodes: ['290'],
    status: 'inProgress',
    userFraction: 0.2,
    releaseNotes: [{ language: 'en-US', text: 'Fixes' }],
  },
  { name: '2.8.1', versionCodes: ['281'], status: 'completed' },
];

describe('Play staged rollouts', () => {
  it('reads a track inside an edit it then discards', async () => {
    const play = fakeEdits(releases);
    expect(await readPlayTrack(play.http, PKG)).toEqual([
      { name: '2.9.0', versionCodes: ['290'], status: 'inProgress', userFraction: 0.2 },
      { name: '2.8.1', versionCodes: ['281'], status: 'completed', userFraction: null },
    ]);
    expect(play.open.size).toBe(0);
  });

  it('halts one release, keeps the others untouched, and is a no-op the second time', async () => {
    const play = fakeEdits(releases);
    const input = {
      track: 'production',
      versionCodes: ['290'],
      target: { status: 'halted' as const },
    };
    expect((await ensurePlayRollout(play.http, PKG, input)).changed).toBe(true);
    expect(play.live()).toEqual([
      { ...releases[0], status: 'halted', userFraction: 0.2 },
      releases[1],
    ]);
    expect((await ensurePlayRollout(play.http, PKG, input)).changed).toBe(false);
    expect(play.open.size).toBe(0);
    expect(play.log.filter((l) => l.endsWith(':commit'))).toHaveLength(1);
  });

  it('completes a rollout by dropping the staged share', async () => {
    const play = fakeEdits(releases);
    await ensurePlayRollout(play.http, PKG, {
      track: 'production',
      versionCodes: ['290'],
      target: { status: 'completed' },
    });
    expect(play.live()[0]).toEqual({
      name: '2.9.0',
      versionCodes: ['290'],
      status: 'completed',
      releaseNotes: [{ language: 'en-US', text: 'Fixes' }],
    });
  });

  it('refuses unknown or finished releases and discards its edit', async () => {
    const play = fakeEdits(releases);
    await expect(
      ensurePlayRollout(play.http, PKG, {
        track: 'production',
        versionCodes: ['281'],
        target: { status: 'halted' },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(
      ensurePlayRollout(play.http, PKG, {
        track: 'production',
        versionCodes: ['999'],
        target: { status: 'halted' },
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(play.open.size).toBe(0);
    expect(play.live()).toEqual(releases);
  });
});

describe('releaseToProduction', () => {
  const live = [{ name: '2.8.1', versionCodes: ['281'], status: 'completed' }];

  it('adds a staged release next to the live one, then is a no-op', async () => {
    const play = fakeEdits(live);
    const first = await releaseToProduction(play.http, PKG, {
      versionCodes: ['290'],
      userFraction: 0.1,
      notes: 'Widgets',
    });
    expect(first).toMatchObject({
      changed: true,
      release: { status: 'inProgress', userFraction: 0.1 },
    });
    expect(play.live()).toEqual([
      ...live,
      {
        versionCodes: ['290'],
        status: 'inProgress',
        userFraction: 0.1,
        releaseNotes: [{ language: 'en-US', text: 'Widgets' }],
      },
    ]);
    const again = await releaseToProduction(play.http, PKG, {
      versionCodes: ['290'],
      userFraction: 0.1,
    });
    expect(again.changed).toBe(false);
    expect(play.open.size).toBe(0);
  });

  it('replaces the live release when going to everyone', async () => {
    const play = fakeEdits(live);
    await releaseToProduction(play.http, PKG, { versionCodes: ['290'], userFraction: 1 });
    expect(play.live()).toEqual([{ versionCodes: ['290'], status: 'completed' }]);
  });

  it('refuses while another rollout is in progress, and discards its edit', async () => {
    const play = fakeEdits(releases);
    await expect(
      releaseToProduction(play.http, PKG, { versionCodes: ['300'], userFraction: 0.1 }),
    ).rejects.toThrow(/rolling out to 20%/);
    expect(play.open.size).toBe(0);
    expect(play.live()).toEqual(releases);
  });
});
