import { mkdir, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CHANGES_STEP, ChangesStepSchema, type StepExecutor } from '@daybreak/agent';
import { appError } from '@daybreak/core';
import { git, gitError } from '../shared/git';
import { applyChanges } from './worktree-changes';

/**
 * Commit what an approved command changed on a new branch, in a worktree
 * under Daybreak's own folder (ADR 0025). The user's checkout is never
 * touched and nothing is pushed. A retry finds its own finished commit.
 */
export function repoChangesExecutors(opts: {
  appId: string;
  repoPath: string | null;
  worktreeRoot: string | undefined;
}): Record<string, StepExecutor> {
  return {
    [CHANGES_STEP]: async (raw) => {
      const step = ChangesStepSchema.parse(raw);
      if (!opts.repoPath)
        throw appError(
          'NOT_FOUND',
          'This app has no linked code folder. Link one from the app’s ⋯ menu → Link code folder.',
        );
      if (!opts.worktreeRoot) throw appError('UNAVAILABLE', 'Daybreak has no worktree folder.');
      const repo = opts.repoPath;
      const wt = join(opts.worktreeRoot, opts.appId, step.branch.replace('/', '__'));
      const onBranch = await git(wt, ['rev-parse', '--abbrev-ref', 'HEAD'])
        .then((b) => b.trim() === step.branch)
        .catch(() => false);

      if (onBranch) {
        const head = (await git(wt, ['rev-parse', 'HEAD'])).trim();
        const last = (await git(wt, ['log', '-1', '--format=%B'])).trim();
        if (head !== step.baseSha && last === step.message.trim())
          return { created: false, sha: head, branch: step.branch, worktree: wt };
        // A half-finished attempt: start the branch's files again from the base.
        await git(wt, ['reset', '--hard', '--quiet', step.baseSha]);
      } else {
        const exists = await git(repo, [
          'rev-parse',
          '--verify',
          '--quiet',
          `refs/heads/${step.branch}`,
        ])
          .then(() => true)
          .catch(() => false);
        if (exists)
          throw appError(
            'INVALID_INPUT',
            `Branch ${step.branch} already exists in the repo. Delete it or ask for a new name.`,
          );
        await mkdir(dirname(wt), { recursive: true });
        await git(repo, ['worktree', 'add', '-b', step.branch, wt, step.baseSha], {
          timeout: 60_000,
        }).catch((err: unknown) => {
          throw gitError(err, 'Could not create the branch');
        });
      }
      const root = await realpath(wt);
      await applyChanges(root, step.patch);
      try {
        await git(root, ['commit', '--no-verify', '-m', step.message], { timeout: 60_000 });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/user\.(name|email)|identity/i.test(msg))
          throw appError(
            'INVALID_INPUT',
            'Git doesn’t know who you are. Set user.name and user.email in git, then retry.',
          );
        throw gitError(err, 'Could not commit the changes');
      }
      const sha = (await git(root, ['rev-parse', 'HEAD'])).trim();
      return { created: true, sha, branch: step.branch, worktree: wt, files: step.files.length };
    },
  };
}
