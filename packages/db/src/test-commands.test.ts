import { expect, it } from 'vitest';
import { openDatabase } from './open';
import { createAppRepo } from './repos/apps';
import { createTestCommandRepo } from './repos/test-commands';

it('sets, replaces and clears an app’s test command, and drops it with the app', async () => {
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
    const repo = createTestCommandRepo(opened.db);
    expect(repo.get(app.id)).toBeNull();
    repo.set(app.id, { argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 10 });
    repo.set(app.id, { argv: ['./gradlew', 'test'], cwd: 'android', timeoutMinutes: 20 });
    expect(repo.get(app.id)).toEqual({
      argv: ['./gradlew', 'test'],
      cwd: 'android',
      timeoutMinutes: 20,
    });
    repo.set(app.id, null);
    expect(repo.get(app.id)).toBeNull();
    repo.set(app.id, { argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 10 });
    opened.sqlite.prepare('DELETE FROM apps WHERE id = ?').run(app.id);
    expect(repo.get(app.id)).toBeNull();
  } finally {
    opened.close();
  }
});
