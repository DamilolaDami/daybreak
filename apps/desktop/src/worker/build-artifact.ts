import { copyFile, lstat, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { BUILD_EXTENSION, type BuildStore, type ReleaseBuild } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { git } from '../shared/git';

const MAX_COPY_BYTES = 1024 * 1024;

/** The approved commit must still be HEAD: the build is of what the user approved. */
export async function requireCommit(root: string, commit: string) {
  const head = (await git(root, ['rev-parse', 'HEAD'])).trim();
  if (head !== commit)
    throw appError(
      'INVALID_INPUT',
      `Your branch moved since the plan was drafted (now ${head.slice(0, 7)}, approved ${commit.slice(0, 7)}). Ask the agent to draft the upload again.`,
    );
}

/**
 * Copy the ignored files a build needs (signing config) from the user's
 * checkout into the build copy. Small regular files only; returns what was
 * copied so it can be removed after the build.
 */
export async function copyIgnoredFiles(repo: string, root: string, files: string[]) {
  const copied: string[] = [];
  for (const rel of files) {
    const from = join(repo, rel);
    const info = await lstat(from).catch(() => null);
    if (!info?.isFile())
      throw appError(
        'NOT_FOUND',
        `${rel} isn’t a file in your checkout. Fix the build settings for this app.`,
      );
    if (info.size > MAX_COPY_BYTES)
      throw appError('INVALID_INPUT', `${rel} is too large to copy (1 MB at most).`);
    const to = join(root, rel);
    await mkdir(dirname(to), { recursive: true });
    await copyFile(from, to);
    copied.push(to);
  }
  return copied;
}

export const removeFiles = (paths: string[]) =>
  Promise.all(paths.map((p) => rm(p, { force: true }))).then(() => undefined);

/** The build's output: the file itself, or the newest file of the right kind in its folder. */
export async function findArtifact(root: string, build: ReleaseBuild, store: BuildStore) {
  const ext = BUILD_EXTENSION[store];
  const path = join(root, build.artifact);
  const info = await stat(path).catch(() => null);
  if (info?.isFile() && extname(path) === ext) return path;
  if (info?.isDirectory()) {
    const found = await Promise.all(
      (await readdir(path))
        .filter((f) => extname(f) === ext)
        .map(async (f) => ({ f: join(path, f), at: (await stat(join(path, f))).mtimeMs })),
    );
    const newest = found.sort((a, b) => b.at - a.at)[0];
    if (newest) return newest.f;
  }
  throw appError(
    'NOT_FOUND',
    `The build finished but there’s no ${ext} at ${build.artifact}. Check “Build output” in the app’s build settings.`,
  );
}
