import { copyFile, lstat, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { appError } from '@daybreak/core';
import { git, gitError } from '../shared/git';

/** Limits that keep a copy or a proposal reviewable (ADR 0025). */
const MAX_PATCH_BYTES = 20 * 1024 * 1024;
const MAX_NEW_FILES = 500;
const MAX_NEW_FILE_BYTES = 5 * 1024 * 1024;
/** A proposal is stored in the plan, so it has to stay small. */
export const MAX_PROPOSED_PATCH_BYTES = 2 * 1024 * 1024;

const inside = (root: string, p: string) => p === root || p.startsWith(root + sep);

async function applyPatch(cwd: string, patch: string, args: string[], what: string) {
  const dir = await mkdtemp(join(tmpdir(), 'daybreak-patch-'));
  const file = join(dir, 'changes.patch');
  try {
    await writeFile(file, patch, { mode: 0o600 });
    await git(cwd, ['apply', '--binary', ...args, file], { timeout: 120_000 }).catch(
      (err: unknown) => {
        throw gitError(err, what);
      },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Copy the user's uncommitted work into the checks worktree: tracked changes
 * as a patch against HEAD, then new files git doesn't ignore. The user's
 * checkout is only read. Returns the paths that differ from the commit.
 */
export async function overlayUncommitted(repo: string, wt: string): Promise<string[]> {
  const patch = await git(repo, ['diff', 'HEAD', '--binary', '--no-ext-diff', '--no-color'], {
    maxBuffer: MAX_PATCH_BYTES,
    timeout: 60_000,
  }).catch((err: unknown) => {
    throw gitError(err, 'Couldn’t read your uncommitted changes (they may be too large)');
  });
  if (patch.trim())
    await applyPatch(wt, patch, [], 'Couldn’t copy your uncommitted changes into the run');
  const changed = (await git(repo, ['diff', 'HEAD', '--name-only', '-z']))
    .split('\0')
    .filter(Boolean);

  const untracked = (await git(repo, ['ls-files', '--others', '--exclude-standard', '-z']))
    .split('\0')
    .filter(Boolean);
  if (untracked.length > MAX_NEW_FILES)
    throw appError(
      'INVALID_INPUT',
      `You have ${untracked.length} new files that git doesn’t ignore; Daybreak copies up to ${MAX_NEW_FILES}. Commit or ignore some first.`,
    );
  const from = await realpath(repo);
  const to = await realpath(wt);
  for (const rel of untracked) {
    const src = resolve(from, rel);
    const dst = resolve(to, rel);
    if (!inside(from, src) || !inside(to, dst)) continue;
    const st = await lstat(src).catch(() => null);
    // Regular files only: links could point anywhere on the Mac.
    if (!st?.isFile()) continue;
    if (st.size > MAX_NEW_FILE_BYTES)
      throw appError(
        'INVALID_INPUT',
        `${rel} is larger than 5 MB, so Daybreak won’t copy it. Commit or ignore it first.`,
      );
    await mkdir(dirname(dst), { recursive: true });
    if (!inside(to, await realpath(dirname(dst)))) continue;
    await copyFile(src, dst);
    changed.push(rel);
  }
  return changed;
}

/**
 * What a command changed in the checks worktree, as a binary patch against
 * HEAD plus the paths. Ignored files (build output) don't count.
 */
export async function collectChanges(
  wt: string,
): Promise<{ baseSha: string; files: string[]; patch: string }> {
  const baseSha = (await git(wt, ['rev-parse', 'HEAD'])).trim();
  await git(wt, ['add', '--all', '--', '.'], { timeout: 60_000 });
  const files = (await git(wt, ['diff', '--cached', '--name-only', '-z', 'HEAD']))
    .split('\0')
    .filter(Boolean);
  const patch = files.length
    ? await git(wt, ['diff', '--cached', '--binary', '--no-ext-diff', '--no-color', 'HEAD'], {
        maxBuffer: MAX_PATCH_BYTES,
        timeout: 60_000,
      }).catch((err: unknown) => {
        throw gitError(err, 'The command changed too much to collect');
      })
    : '';
  return { baseSha, files, patch };
}

/** Apply a collected patch to a branch's worktree and stage it. */
export const applyChanges = (wt: string, patch: string) =>
  applyPatch(wt, patch, ['--index'], 'The changes no longer apply to that commit');
