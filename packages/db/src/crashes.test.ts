import { expect, it } from 'vitest';
import { openDatabase } from './open';
import { createAppRepo } from './repos/apps';
import { createCrashRepo, type CrashInput } from './repos/crashes';

const issue = (externalId: string, signal: CrashInput['signal'], events24h = 1): CrashInput => ({
  externalId,
  shortId: `APP-${externalId}`,
  title: `Crash ${externalId}`,
  culprit: null,
  level: 'fatal',
  permalink: null,
  firstSeen: 1,
  lastSeen: 2,
  events24h,
  median7d: 1,
  daily: [1, events24h],
  users: 3,
  release: '1.0',
  status: 'unresolved',
  signal,
  raw: { id: externalId },
});

it('upserts issues, alerts only on new signals and resolves what Sentry dropped', async () => {
  const opened = await openDatabase(':memory:');
  try {
    const app = createAppRepo(opened.db).create({
      name: 'Example',
      bundleId: null,
      packageName: null,
      ascAppId: null,
      ascCredentialId: null,
      playCredentialId: null,
      repoPath: null,
    });
    const crashes = createCrashRepo(opened.db);
    const first = crashes.replaceForApp(
      app.id,
      [issue('1', 'spike', 40), issue('2', 'steady')],
      10,
    );
    expect(first.map((a) => [a.title, a.signal])).toEqual([['Crash 1', 'spike']]);
    // Still spiking: no second alert. Issue 2 is gone from Sentry's unresolved list.
    expect(crashes.replaceForApp(app.id, [issue('1', 'spike', 50)], 20)).toEqual([]);
    const open = crashes.unresolved([app.id]);
    expect(open.map((i) => [i.externalId, i.events24h, i.daily])).toEqual([['1', 50, [1, 50]]]);
    const id = open[0]?.id ?? '';
    expect(crashes.get(id)).toMatchObject({ shortId: 'APP-1', raw: { id: '1' } });
    crashes.clearApp(app.id);
    expect(crashes.get(id)).toBeNull();
  } finally {
    opened.close();
  }
});
