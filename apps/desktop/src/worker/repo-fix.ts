import { lstat, mkdir, readFile, realpath, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { z } from 'zod';
import { applyEdits, FIX_STEP, RepoPathSchema, sha256, type StepExecutor } from '@daybreak/agent';
import { TestCommandSchema, type TestCommand } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { git, gitError } from '../shared/git';
import { runTests, type TestRun } from './test-runner';

/**
 * Executors for approved crash-fix plans. Everything happens on a new branch
 * in a worktree under Daybreak's own folder: the user's checkout, current
 * branch and uncommitted work are never touched, and nothing is pushed
 * (there is no push code path at all). Each step is an "ensure", so a retry
 * picks up where a half-applied plan stopped.
 */
const Branch = z.string().regex(/^daybreak\/fix-[a-z0-9-]+$/);
const Sha = z.string().regex(/^[0-9a-f]{40}([0-9a-f]{24})?$/);
const WorktreeStep = z.object({ branch: Branch, baseSha: Sha });
const EditStep = z.object({
  branch: Branch,
  path: RepoPathSchema,
  beforeHash: z.string().length(64),
  afterHash: z.string().length(64),
  edits: z.array(z.object({ find: z.string().min(1), replace: z.string() })).min(1),
});
const TestStep = TestCommandSchema.extend({ branch: Branch });
const CreateStep = z.object({
  branch: Branch,
  path: RepoPathSchema,
  content: z.string().min(1),
  afterHash: z.string().length(64),
});
const DeleteStep = z.object({
  branch: Branch,
  path: RepoPathSchema,
  beforeHash: z.string().length(64),
});
const CommitStep = z.object({
  branch: Branch,
  baseSha: Sha,
  message: z.string().min(1),
  paths: z.array(RepoPathSchema).min(1),
});

export function repoFixExecutors(opts: {
  appId: string;
  repoPath: string | null;
  worktreeRoot: string | undefined;
  /** The test command the user has set now (never the plan's own copy). */
  testCommand?: () => TestCommand | null;
  /** Environment for the tests: PATH plus a toolchain allowlist, no secrets. */
  testEnv?: () => Promise<Record<string, string>>;
  run?: typeof runTests;
}): Record<string, StepExecutor> {
  const repo = () => {
    if (!opts.repoPath)
      throw appError(
        'NOT_FOUND',
        'This app has no linked code folder. Link one from the app’s ⋯ menu → Link code folder.',
      );
    return opts.repoPath;
  };
  const worktreeOf = (branch: string) => {
    if (!opts.worktreeRoot) throw appError('UNAVAILABLE', 'Daybreak has no worktree folder.');
    return join(opts.worktreeRoot, opts.appId, branch.replace('/', '__'));
  };
  const currentBranch = (wt: string) =>
    git(wt, ['rev-parse', '--abbrev-ref', 'HEAD'])
      .then((b) => b.trim())
      .catch(() => null);

  /** The fix branch's worktree, real path, or a clear error when it's gone. */
  const rootOf = async (branch: string) => {
    const wt = worktreeOf(branch);
    if ((await currentBranch(wt)) !== branch)
      throw appError('NOT_FOUND', 'The fix branch’s worktree is missing. Apply the plan again.');
    return realpath(wt);
  };

  return {
    [FIX_STEP.worktree]: async (i) => {
      const { branch, baseSha } = WorktreeStep.parse(i);
      const wt = worktreeOf(branch);
      if ((await currentBranch(wt)) === branch) return { created: false, branch, worktree: wt };
      const exists = await git(repo(), ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])
        .then(() => true)
        .catch(() => false);
      if (exists)
        throw appError(
          'INVALID_INPUT',
          `Branch ${branch} already exists in the repo. Delete it or ask for a new fix.`,
        );
      await mkdir(dirname(wt), { recursive: true });
      await git(repo(), ['worktree', 'add', '-b', branch, wt, baseSha], { timeout: 60_000 }).catch(
        (err: unknown) => {
          throw gitError(err, 'Could not create the fix branch');
        },
      );
      return { created: true, branch, worktree: wt };
    },

    [FIX_STEP.edit]: async (i) => {
      const step = EditStep.parse(i);
      const wt = worktreeOf(step.branch);
      if ((await currentBranch(wt)) !== step.branch)
        throw appError('NOT_FOUND', 'The fix branch’s worktree is missing. Apply the plan again.');
      const root = await realpath(wt);
      const file = resolve(root, step.path);
      // Never write outside the worktree or through a link.
      const st = await lstat(file).catch(() => null);
      if (!file.startsWith(root + sep) || !st?.isFile())
        throw appError('NOT_FOUND', `${step.path} isn’t a regular file in the fix branch.`);
      const before = await readFile(file, 'utf8');
      const hash = sha256(before);
      if (hash === step.afterHash) return { changed: false, path: step.path };
      if (hash !== step.beforeHash)
        throw appError(
          'INVALID_INPUT',
          `${step.path} changed since the fix was drafted. Ask for a new fix.`,
        );
      const after = applyEdits(step.path, before, step.edits);
      if (sha256(after) !== step.afterHash)
        throw appError(
          'INVALID_INPUT',
          `${step.path}: the edit came out differently. Ask for a new fix.`,
        );
      await writeFile(file, after, 'utf8');
      return { changed: true, path: step.path };
    },

    [FIX_STEP.create]: async (i) => {
      const step = CreateStep.parse(i);
      const root = await rootOf(step.branch);
      const file = resolve(root, step.path);
      if (!file.startsWith(root + sep))
        throw appError('INVALID_INPUT', `${step.path} is outside the fix branch.`);
      const st = await lstat(file).catch(() => null);
      if (st) {
        if (st.isFile() && sha256(await readFile(file, 'utf8')) === step.afterHash)
          return { changed: false, path: step.path };
        throw appError('INVALID_INPUT', `${step.path} already exists in the fix branch.`);
      }
      await mkdir(dirname(file), { recursive: true });
      // The folders it lives in must also be inside the worktree (no links out).
      const parent = await realpath(dirname(file));
      if (parent !== root && !parent.startsWith(root + sep))
        throw appError('INVALID_INPUT', `${step.path} is outside the fix branch.`);
      await writeFile(file, step.content, { encoding: 'utf8', flag: 'wx' });
      return { changed: true, path: step.path };
    },

    [FIX_STEP.remove]: async (i) => {
      const step = DeleteStep.parse(i);
      const root = await rootOf(step.branch);
      const file = resolve(root, step.path);
      if (!file.startsWith(root + sep))
        throw appError('INVALID_INPUT', `${step.path} is outside the fix branch.`);
      const st = await lstat(file).catch(() => null);
      if (!st) return { changed: false, path: step.path };
      if (!st.isFile() || sha256(await readFile(file, 'utf8')) !== step.beforeHash)
        throw appError(
          'INVALID_INPUT',
          `${step.path} changed since the fix was drafted. Ask for a new fix.`,
        );
      await unlink(file);
      return { changed: true, path: step.path };
    },

    [FIX_STEP.test]: async (i) => {
      const step = TestStep.parse(i);
      const current = opts.testCommand?.() ?? null;
      // Approval covered the command shown in the plan; refuse if Settings changed since.
      if (
        !current ||
        current.argv.join('\u0000') !== step.argv.join('\u0000') ||
        current.cwd !== step.cwd ||
        current.timeoutMinutes !== step.timeoutMinutes
      )
        throw appError(
          'FORBIDDEN',
          'The test command in Settings changed since this plan was drafted. Ask for the fix again.',
        );
      const wt = worktreeOf(step.branch);
      if ((await currentBranch(wt)) !== step.branch)
        throw appError('NOT_FOUND', 'The fix branch’s worktree is missing. Apply the plan again.');
      const root = await realpath(wt);
      const dir = resolve(root, step.cwd);
      const st = await stat(dir).catch(() => null);
      if ((dir !== root && !dir.startsWith(root + sep)) || !st?.isDirectory())
        throw appError('NOT_FOUND', `The folder “${step.cwd}” isn’t in the fix branch.`);
      const result: TestRun = await (opts.run ?? runTests)({
        argv: step.argv,
        cwd: dir,
        env: (await opts.testEnv?.()) ?? { PATH: process.env.PATH ?? '' },
        timeoutMs: step.timeoutMinutes * 60_000,
      });
      const last = (n: number) => result.tail.split('\n').slice(-n).join('\n');
      if (result.timedOut)
        throw appError(
          'TESTS_FAILED',
          `The tests didn’t finish within ${step.timeoutMinutes} minutes and were stopped.\n${last(15)}`,
        );
      if (result.exitCode !== 0)
        throw appError(
          'TESTS_FAILED',
          `The tests failed (exit code ${result.exitCode ?? 'none'}). Nothing was committed.\n${last(15)}`,
        );
      return { passed: true, durationMs: result.durationMs, output: last(40) };
    },

    [FIX_STEP.commit]: async (i) => {
      const step = CommitStep.parse(i);
      const wt = worktreeOf(step.branch);
      if ((await currentBranch(wt)) !== step.branch)
        throw appError('NOT_FOUND', 'The fix branch’s worktree is missing. Apply the plan again.');
      const head = (await git(wt, ['rev-parse', 'HEAD'])).trim();
      if (head !== step.baseSha) {
        const last = (await git(wt, ['log', '-1', '--format=%B'])).trim();
        if (last === step.message.trim())
          return { created: false, sha: head, branch: step.branch, worktree: wt };
      }
      try {
        await git(wt, ['add', '--', ...step.paths]);
        await git(wt, ['commit', '--no-verify', '-m', step.message], { timeout: 60_000 });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/user\.(name|email)|identity/i.test(msg))
          throw appError(
            'INVALID_INPUT',
            'Git doesn’t know who you are. Set user.name and user.email in git, then retry.',
          );
        throw gitError(err, 'Could not commit the fix');
      }
      const sha = (await git(wt, ['rev-parse', 'HEAD'])).trim();
      return { created: true, sha, branch: step.branch, worktree: wt };
    },
  };
}
