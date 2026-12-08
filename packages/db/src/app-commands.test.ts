import { expect, it } from 'vitest';
import { openDatabase } from './open';
import { createAppRepo } from './repos/apps';
import { createAppCommandRepo } from './repos/app-commands';

it('adds, edits, lists and removes an app’s commands, and drops them with the app', async () => {
  const opened = await openDatabase(':memory:');
  try {
    const app = createAppRepo(opened.db).create({
      name: 'Fernly',
      bundleId: null,
      packageName: null,
      ascAppId: null,
      ascCredentialId: null,
      playCredentialId: null,
      repoPath: '/tmp/fernly',
    });
    const repo = createAppCommandRepo(opened.db, { now: () => 1000 });
    expect(repo.list(app.id)).toEqual([]);
    const lint = repo.save(app.id, null, {
      label: 'Lint',
      argv: ['./gradlew', 'lint'],
      cwd: 'android',
      timeoutMinutes: 10,
      mode: 'auto',
      env: { GRADLE_OPTS: '-Xmx2g' },
    });
    const analyze = repo.save(app.id, null, {
      label: 'Analyze',
      argv: ['flutter', 'analyze'],
      cwd: '',
      timeoutMinutes: 5,
      mode: 'auto',
      env: {},
    });
    expect(repo.list(app.id).map((c) => c.label)).toEqual(['Analyze', 'Lint']);

    repo.save(app.id, lint.id, { ...lint, mode: 'ask' });
    expect(repo.get(app.id, lint.id)?.mode).toBe('ask');
    expect(() => repo.save(app.id, '00000000-0000-4000-8000-000000000000', lint)).toThrow(
      /removed/,
    );

    repo.remove(app.id, analyze.id);
    expect(repo.list(app.id).map((c) => c.id)).toEqual([lint.id]);

    // Another app can't read or change this app's commands by id.
    expect(repo.get('00000000-0000-4000-8000-000000000001', lint.id)).toBeNull();

    opened.sqlite.prepare('DELETE FROM apps WHERE id = ?').run(app.id);
    expect(repo.list(app.id)).toEqual([]);
  } finally {
    opened.close();
  }
});

it('links, changes and unlinks an app’s code folder', async () => {
  const opened = await openDatabase(':memory:');
  try {
    const repo = createAppRepo(opened.db);
    const app = repo.create({
      name: 'Kiln',
      bundleId: null,
      packageName: null,
      ascAppId: null,
      ascCredentialId: null,
      playCredentialId: null,
      repoPath: null,
    });
    expect(repo.setRepoPath(app.id, '/code/kiln')?.repoPath).toBe('/code/kiln');
    expect(repo.get(app.id)?.repoPath).toBe('/code/kiln');
    expect(repo.setRepoPath(app.id, null)?.repoPath).toBeNull();
    expect(repo.setRepoPath('missing', '/x')).toBeNull();
  } finally {
    opened.close();
  }
});
