import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { CHANGES_STEP } from '@daybreak/agent';
import { prepareChecksWorktree } from './checks-worktree';
import { repoChangesExecutors } from './repo-changes';
import { collectChanges, overlayUncommitted } from './worktree-changes';

const APP = '00000000-0000-4000-8000-000000000001';
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function tempRepo() {
  const root = mkdtempSync(join(tmpdir(), 'daybreak-changes-'));
  dirs.push(root);
  const repo = join(root, 'repo');
  mkdirSync(join(repo, 'lib'), { recursive: true });
  const g = (...args: string[]) =>
    execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  g('config', 'user.name', 'Test');
  g('config', 'user.email', 'test@example.com');
  writeFileSync(join(repo, '.gitignore'), 'build/\n.env\n');
  writeFileSync(join(repo, 'lib/a.dart'), 'void a() {}\n');
  writeFileSync(join(repo, 'lib/old.dart'), 'void old() {}\n');
  g('add', '.');
  g('commit', '-q', '-m', 'init');
  return { repo, root, worktrees: join(root, 'worktrees'), g };
}

it('copies uncommitted edits, deletions and new files into the copy, but not ignored files or links', async () => {
  const { repo, root, worktrees } = tempRepo();
  writeFileSync(join(repo, 'lib/a.dart'), 'void a() { work(); }\n');
  rmSync(join(repo, 'lib/old.dart'));
  writeFileSync(join(repo, 'lib/new.dart'), 'void n() {}\n');
  writeFileSync(join(repo, '.env'), 'SECRET=1\n');
  writeFileSync(join(root, 'outside.txt'), 'private');
  symlinkSync(join(root, 'outside.txt'), join(repo, 'lib/link.txt'));

  const wt = await prepareChecksWorktree(repo, worktrees, APP);
  const changed = await overlayUncommitted(repo, wt);

  expect(readFileSync(join(wt, 'lib/a.dart'), 'utf8')).toBe('void a() { work(); }\n');
  expect(existsSync(join(wt, 'lib/old.dart'))).toBe(false);
  expect(readFileSync(join(wt, 'lib/new.dart'), 'utf8')).toBe('void n() {}\n');
  expect(existsSync(join(wt, '.env'))).toBe(false);
  expect(existsSync(join(wt, 'lib/link.txt'))).toBe(false);
  expect(changed.sort()).toEqual(['lib/a.dart', 'lib/new.dart', 'lib/old.dart']);
  // The user's checkout is unchanged.
  expect(readFileSync(join(repo, 'lib/a.dart'), 'utf8')).toBe('void a() { work(); }\n');
});

it('collects what a command changed and commits it on a new branch without touching the checkout', async () => {
  const { repo, worktrees, g } = tempRepo();
  writeFileSync(join(repo, 'lib/a.dart'), 'MY UNCOMMITTED WORK\n');
  const wt = await prepareChecksWorktree(repo, worktrees, APP);
  // What a formatter might do.
  writeFileSync(join(wt, 'lib/a.dart'), 'void a() {}\n// formatted\n');
  writeFileSync(join(wt, 'lib/gen.g.dart'), '// generated\n');
  mkdirSync(join(wt, 'build'));
  writeFileSync(join(wt, 'build/out.txt'), 'ignored');

  const found = await collectChanges(wt);
  expect(found.files.sort()).toEqual(['lib/a.dart', 'lib/gen.g.dart']);
  expect(found.baseSha).toBe(g('rev-parse', 'HEAD'));

  const exec = repoChangesExecutors({ appId: APP, repoPath: repo, worktreeRoot: worktrees })[
    CHANGES_STEP
  ];
  const step = {
    branch: 'daybreak/format-code',
    baseSha: found.baseSha,
    message: 'style: format code',
    files: found.files,
    patch: found.patch,
  };
  const ctx = { idempotencyKey: 'k' } as never;
  await expect(exec?.(step, ctx)).resolves.toMatchObject({ created: true });
  expect(g('log', '-1', '--format=%s', 'daybreak/format-code')).toBe('style: format code');
  expect(g('show', 'daybreak/format-code:lib/gen.g.dart')).toBe('// generated');
  // A retry finds its own commit; the checkout and its branch are untouched.
  await expect(exec?.(step, ctx)).resolves.toMatchObject({ created: false });
  expect(g('rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
  expect(readFileSync(join(repo, 'lib/a.dart'), 'utf8')).toBe('MY UNCOMMITTED WORK\n');
});

it('refuses a branch name that already exists in the repo', async () => {
  const { repo, worktrees, g } = tempRepo();
  g('branch', 'daybreak/taken');
  const exec = repoChangesExecutors({ appId: APP, repoPath: repo, worktreeRoot: worktrees })[
    CHANGES_STEP
  ];
  await expect(
    exec?.(
      {
        branch: 'daybreak/taken',
        baseSha: g('rev-parse', 'HEAD'),
        message: 'x',
        files: ['lib/a.dart'],
        patch: 'diff',
      },
      { idempotencyKey: 'k' } as never,
    ),
  ).rejects.toThrow(/already exists/);
});
