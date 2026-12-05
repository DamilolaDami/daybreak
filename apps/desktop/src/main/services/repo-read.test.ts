import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fileAtHead, readRepoFile, searchRepo } from './repo-read';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function repo() {
  const r = mkdtempSync(join(tmpdir(), 'daybreak-read-'));
  dirs.push(r);
  const g = (...a: string[]) => execFileSync('git', ['-C', r, ...a], { encoding: 'utf8' });
  execFileSync('git', ['init', '-q', r]);
  g('config', 'user.name', 'T');
  g('config', 'user.email', 't@example.com');
  mkdirSync(join(r, 'lib'));
  writeFileSync(
    join(r, 'lib/cart.dart'),
    'class Cart {\n  final items = [];\n  get first => items[0];\n}\n',
  );
  g('add', '.');
  g('commit', '-q', '-m', 'init');
  writeFileSync(join(r, '.env'), 'SECRET_KEY=items[0]\n');
  return r;
}

describe('repo reads', () => {
  it('searches and reads tracked files at HEAD only', async () => {
    const r = repo();
    const found = await searchRepo(r, 'ITEMS[0]');
    expect(found.matches).toEqual([
      { path: 'lib/cart.dart', line: 3, text: 'get first => items[0];' },
    ]);
    expect((await searchRepo(r, 'nothing like this')).matches).toEqual([]);
    const file = await readRepoFile(r, 'lib/cart.dart', 2, 3);
    expect(file).toMatchObject({ from: 2, to: 3, totalLines: 5 });
    expect(file.content).toBe('2:   final items = [];\n3:   get first => items[0];');
  });

  it('never reads untracked files or paths outside the repo', async () => {
    const r = repo();
    await expect(fileAtHead(r, '.env')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(fileAtHead(r, '../etc/passwd')).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(fileAtHead(r, '/etc/passwd')).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});
