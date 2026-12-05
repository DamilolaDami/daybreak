import { expect, it } from 'vitest';
import { openDatabase } from './open';
import { createAppRepo } from './repos/apps';
import { createMemoryRepo } from './repos/memory';

const appInput = (name: string) => ({
  name,
  bundleId: null,
  packageName: null,
  ascAppId: null,
  ascCredentialId: null,
  playCredentialId: null,
  repoPath: null,
});

it('keeps per-app and global notes, edits them, and drops an app’s notes with the app', async () => {
  const opened = await openDatabase(':memory:');
  try {
    const apps = createAppRepo(opened.db);
    const a = apps.create(appInput('Fernly'));
    const b = apps.create(appInput('Lunomeal'));
    let t = 1000;
    const memory = createMemoryRepo(opened.db, { now: () => (t += 1) });
    const global = memory.add({
      appId: null,
      text: 'Reply warmly, never promise dates',
      source: 'user',
    });
    const fernly = memory.add({
      appId: a.id,
      text: 'Never discount the yearly plan',
      source: 'agent',
    });
    memory.add({ appId: b.id, text: 'Lunomeal ships on Fridays', source: 'user' });

    expect(memory.list(a.id).map((m) => m.text)).toEqual([
      'Never discount the yearly plan',
      'Reply warmly, never promise dates',
    ]);
    expect(memory.list()).toHaveLength(3);

    const edited = memory.update(global.id, '  Reply warmly; never promise dates  ');
    expect(edited.text).toBe('Reply warmly; never promise dates');
    expect(edited.updatedAt).toBeGreaterThan(global.updatedAt);
    expect(() => memory.update(fernly.id, 'x')).toThrow();

    opened.sqlite.prepare('DELETE FROM apps WHERE id = ?').run(a.id);
    expect(memory.list().map((m) => m.appId)).not.toContain(a.id);

    memory.delete(global.id);
    expect(memory.list().map((m) => m.text)).toEqual(['Lunomeal ships on Fridays']);
  } finally {
    opened.close();
  }
});
