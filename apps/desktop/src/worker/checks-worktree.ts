import { mkdir, realpath, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { appError } from '@daybreak/core';
import { git, gitError } from '../shared/git';

/**
 * The folder where an app's commands run (ADR 0022): a worktree of the
 * linked repo under Daybreak's own folder, detached at the repo's HEAD and
 * reset before every run. The user's checkout and uncommitted work are never
 * used. Ignored build output is kept so later runs are incremental.
 */
export async function prepareChecksWorktree(
  repo: string,
  root: string | undefined,
  appId: string,
): Promise<string> {
  if (!root) throw appError('UNAVAILABLE', 'Daybreak has no worktree folder.');
  const wt = join(root, appId, 'daybreak__checks');
  const head = (
    await git(repo, ['rev-parse', '--verify', 'HEAD']).catch((err: unknown) => {
      throw gitError(err, `${repo} isn’t a git repository with at least one commit`);
    })
  ).trim();

  const ours = await sameRepo(repo, wt);
  if (!ours) {
    // A stale or foreign folder in our own directory: start it again.
    await rm(wt, { recursive: true, force: true });
    await git(repo, ['worktree', 'prune']).catch(() => undefined);
    await mkdir(dirname(wt), { recursive: true });
    await git(repo, ['worktree', 'add', '--detach', '--force', wt, head], {
      timeout: 120_000,
    }).catch((err: unknown) => {
      throw gitError(err, 'Couldn’t prepare a copy of the repo to run the command in');
    });
  } else {
    const reset = async (args: string[]) =>
      git(wt, args, { timeout: 120_000 }).catch((err: unknown) => {
        throw gitError(err, 'Couldn’t reset the command folder to the latest commit');
      });
    await reset(['checkout', '--detach', '--force', head]);
    await reset(['reset', '--hard', '--quiet', head]);
    await reset(['clean', '-fd', '--quiet']);
  }
  return realpath(wt);
}

async function sameRepo(repo: string, wt: string): Promise<boolean> {
  const common = (cwd: string) =>
    git(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
      .then((s) => realpath(s.trim()))
      .catch(() => null);
  const [a, b] = await Promise.all([common(repo), common(wt)]);
  if (!a || !b || a !== b) return false;
  // The folder must be the worktree's own root, not a folder inside another checkout.
  const top = await git(wt, ['rev-parse', '--show-toplevel'])
    .then((s) => realpath(s.trim()))
    .catch(() => null);
  return top === (await realpath(wt).catch(() => null));
}

/** A folder inside the worktree, or a clear error. */
export async function folderIn(root: string, cwd: string): Promise<string> {
  const dir = resolve(root, cwd);
  if (dir !== root && !dir.startsWith(root + sep))
    throw appError('INVALID_INPUT', 'Use a folder inside the repo.');
  const real = await realpath(dir).catch(() => null);
  const isDir = real ? (await stat(real).catch(() => null))?.isDirectory() : false;
  if (!real || !isDir || (real !== root && !real.startsWith(root + sep)))
    throw appError('NOT_FOUND', `The folder “${cwd}” isn’t in the latest commit.`);
  return real;
}
