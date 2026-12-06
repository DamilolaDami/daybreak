import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { folderIn, prepareChecksWorktree } from './checks-worktree';

const APP = '00000000-0000-4000-8000-000000000001';
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function tempRepo() {
  const root = mkdtempSync(join(tmpdir(), 'daybreak-checks-'));
  dirs.push(root);
  const repo = join(root, 'repo');
  mkdirSync(join(repo, 'ios'), { recursive: true });
  const g = (...args: string[]) =>
    execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  g('config', 'user.name', 'Test');
  g('config', 'user.email', 'test@example.com');
  writeFileSync(join(repo, '.gitignore'), 'build/\n');
  writeFileSync(join(repo, 'ios/app.swift'), 'let v = 1\n');
  g('add', '.');
  g('commit', '-q', '-m', 'init');
  return { repo, root: join(root, 'worktrees'), g };
}

it('runs from a copy of HEAD, never the user’s uncommitted work, and resets between runs', async () => {
  const { repo, root, g } = tempRepo();
  writeFileSync(join(repo, 'ios/app.swift'), 'WORK IN PROGRESS\n');
  writeFileSync(join(repo, '.env'), 'SECRET=1\n');

  const wt = await prepareChecksWorktree(repo, root, APP);
  expect(readFileSync(join(wt, 'ios/app.swift'), 'utf8')).toBe('let v = 1\n');
  expect(existsSync(join(wt, '.env'))).toBe(false);

  // A command dirtied the copy and left build output behind.
  writeFileSync(join(wt, 'ios/app.swift'), 'changed by a command\n');
  writeFileSync(join(wt, 'stray.txt'), 'x');
  mkdirSync(join(wt, 'build'));
  writeFileSync(join(wt, 'build/cache'), 'kept');
  // And the user committed something new.
  writeFileSync(join(repo, 'ios/new.swift'), 'let n = 2\n');
  g('add', 'ios/new.swift');
  g('commit', '-q', '-m', 'more');

  const again = await prepareChecksWorktree(repo, root, APP);
  expect(again).toBe(wt);
  expect(readFileSync(join(wt, 'ios/app.swift'), 'utf8')).toBe('let v = 1\n');
  expect(existsSync(join(wt, 'ios/new.swift'))).toBe(true);
  expect(existsSync(join(wt, 'stray.txt'))).toBe(false);
  expect(readFileSync(join(wt, 'build/cache'), 'utf8')).toBe('kept');
  // The user's checkout is exactly as they left it.
  expect(readFileSync(join(repo, 'ios/app.swift'), 'utf8')).toBe('WORK IN PROGRESS\n');
  expect(g('rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
}, 30_000);

it('only resolves folders inside the copy', async () => {
  const { repo, root } = tempRepo();
  const wt = await prepareChecksWorktree(repo, root, APP);
  expect(await folderIn(wt, 'ios')).toBe(join(wt, 'ios'));
  await expect(folderIn(wt, '../..')).rejects.toThrow(/inside the repo/);
  await expect(folderIn(wt, 'android')).rejects.toThrow(/isn’t in the latest commit/);
  await expect(folderIn(wt, 'ios/app.swift')).rejects.toThrow(/isn’t in the latest commit/);
}, 30_000);
