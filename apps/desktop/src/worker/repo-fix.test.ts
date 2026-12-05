import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildCrashFixPlan, CrashFixSchema, FIX_STEP } from '@daybreak/agent';
import { repoFixExecutors } from './repo-fix';

const APP = '00000000-0000-4000-8000-000000000001';
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function tempRepo() {
  const root = mkdtempSync(join(tmpdir(), 'daybreak-fix-'));
  dirs.push(root);
  const repo = join(root, 'repo');
  mkdirSync(join(repo, 'lib'), { recursive: true });
  const g = (...args: string[]) =>
    execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  g('config', 'user.name', 'Test');
  g('config', 'user.email', 'test@example.com');
  writeFileSync(join(repo, 'lib/cart.dart'), 'final first = items[0];\nreturn first.price;\n');
  g('add', '.');
  g('commit', '-q', '-m', 'init');
  // Uncommitted work in the user's checkout must survive untouched.
  writeFileSync(join(repo, 'lib/cart.dart'), 'WORK IN PROGRESS\n');
  return { repo, worktrees: join(root, 'worktrees'), g };
}

const fix = CrashFixSchema.parse({
  title: 'Guard empty cart',
  explanation: 'items[0] throws on an empty cart.',
  edits: [{ path: 'lib/cart.dart', find: 'items[0]', replace: 'items.firstOrNull' }],
});

describe('repo fix executors', () => {
  it('creates the branch in its own worktree, edits, commits, and is safe to re-run', async () => {
    const { repo, worktrees, g } = tempRepo();
    const base = g('rev-parse', 'HEAD');
    const plan = buildCrashFixPlan({
      appId: APP,
      appName: 'EatWise',
      baseSha: base,
      files: { 'lib/cart.dart': g('show', 'HEAD:lib/cart.dart') + '\n' },
      fix,
    });
    const exec = repoFixExecutors({ appId: APP, repoPath: repo, worktreeRoot: worktrees });
    const run = async () => {
      const out = [];
      for (const s of plan.steps) {
        const e = exec[s.kind];
        if (!e) throw new Error(`no executor for ${s.kind}`);
        out.push(await e(s.input, { idempotencyKey: s.id }));
      }
      return out;
    };

    const first = await run();
    const commit = first[2] as { created: boolean; sha: string; worktree: string; branch: string };
    expect(commit.created).toBe(true);
    expect(readFileSync(join(commit.worktree, 'lib/cart.dart'), 'utf8')).toBe(
      'final first = items.firstOrNull;\nreturn first.price;\n',
    );
    expect(g('log', '-1', '--format=%s', commit.branch)).toBe('Guard empty cart');
    expect(g('rev-parse', `${commit.branch}~1`)).toBe(base);

    // The user's checkout: same branch, uncommitted work intact, no remote touched.
    expect(g('rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
    expect(readFileSync(join(repo, 'lib/cart.dart'), 'utf8')).toBe('WORK IN PROGRESS\n');

    const again = await run();
    expect(
      again.map(
        (r) =>
          (r as { created?: boolean; changed?: boolean }).created ??
          (r as { changed: boolean }).changed,
      ),
    ).toEqual([false, false, false]);
    expect(g('rev-list', '--count', commit.branch)).toBe('2');
  });

  it('refuses a branch that already exists and paths outside the repo', async () => {
    const { repo, worktrees, g } = tempRepo();
    const base = g('rev-parse', 'HEAD');
    const exec = repoFixExecutors({ appId: APP, repoPath: repo, worktreeRoot: worktrees });
    g('branch', 'daybreak/fix-taken-aaaaaaa');
    await expect(
      exec[FIX_STEP.worktree]?.(
        { branch: 'daybreak/fix-taken-aaaaaaa', baseSha: base },
        { idempotencyKey: 'x' },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(
      exec[FIX_STEP.edit]?.(
        {
          branch: 'daybreak/fix-taken-aaaaaaa',
          path: '../repo/lib/cart.dart',
          beforeHash: 'a'.repeat(64),
          afterHash: 'b'.repeat(64),
          edits: [{ find: 'a', replace: 'b' }],
        },
        { idempotencyKey: 'y' },
      ),
    ).rejects.toThrow();
  });
});
