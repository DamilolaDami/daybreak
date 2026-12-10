import { constants } from 'node:fs';
import { open, readdir, realpath } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  ScreenshotOrderSchema,
  screenshotSizeProblem,
  screenshotSlotsFor,
  type ScreenshotOrder,
} from '@daybreak/contracts';
import { appError, toAppError } from '@daybreak/core';
import type { GrantedFolder } from '@daybreak/contracts';
import { resolveGranted, type FolderPlaces } from './granted-folders';
import { imageSize, type ScreenshotStaging } from './screenshots';

const MAX_BYTES = 10 * 1024 * 1024;
/** Enough for a PNG header and the start-of-frame of nearly every JPEG. */
const PROBE_BYTES = 256 * 1024;
const SKIP = new Set(['node_modules', 'vendor', 'Pods', 'build', 'dist', 'DerivedData']);
const within = (root: string, path: string) => {
  const rel = relative(root, path);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
};

/**
 * Only regular images under the linked folder; no symlinks or arbitrary
 * filesystem reads. `probe` reads just the header (for listing); otherwise the
 * whole file is read, bounded, for staging.
 */
async function imageInRepo(root: string, path: string, probe = false) {
  if (!within(root, path) || !/\.(png|jpe?g)$/i.test(path))
    throw appError('INVALID_INPUT', 'Choose a PNG or JPEG inside the app’s linked folder.');
  const canonical = await realpath(path);
  if (canonical !== path || !within(root, canonical))
    throw appError('INVALID_INPUT', 'Screenshot assets cannot use symbolic links.');
  const handle = await open(canonical, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_BYTES)
      throw appError(
        'INVALID_INPUT',
        'Screenshot assets must be regular files no larger than 10 MB.',
      );
    const read = async (limit: number) => {
      // A bounded read also protects against files growing between stat and read.
      const buffer = Buffer.alloc(limit + 1);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      return { bytes: buffer.subarray(0, bytesRead), over: bytesRead > limit };
    };
    let { bytes, over } = await read(probe ? PROBE_BYTES : MAX_BYTES);
    let size = imageSize(bytes);
    // A JPEG with large metadata can put its frame header past the probe.
    if (probe && !size) ({ bytes, over } = await read(MAX_BYTES));
    size ??= imageSize(bytes);
    if ((!probe && over) || !size)
      throw appError('INVALID_INPUT', 'That file is not a supported screenshot.');
    return { bytes, width: size.width, height: size.height, size: stat.size };
  } finally {
    await handle.close();
  }
}

/**
 * PNG and JPEG files in the linked folder, those that fit an App Store slot
 * first. `fits` names the slots each one fits, so an agent never has to guess.
 */
export async function listScreenshotAssets(repoPath: string) {
  const root = await realpath(repoPath);
  const files: { path: string; width: number; height: number; size: number; fits: string[] }[] = [];
  let visited = 0;
  let truncated = false;
  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 10) {
      truncated = true;
      return;
    }
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (++visited > 5000 || files.length >= 100) {
        truncated = true;
        return;
      }
      if (entry.name.startsWith('.') || SKIP.has(entry.name) || entry.isSymbolicLink()) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path, depth + 1);
      else if (entry.isFile() && /\.(png|jpe?g)$/i.test(entry.name)) {
        const image = await imageInRepo(root, path, true).catch(() => null);
        if (image)
          files.push({
            path: relative(root, path),
            width: image.width,
            height: image.height,
            size: image.size,
            fits: screenshotSlotsFor(image.width, image.height),
          });
      }
    }
  }
  await walk(root, 0);
  files.sort(
    (a, b) => Number(b.fits.length > 0) - Number(a.fits.length > 0) || a.path.localeCompare(b.path),
  );
  return { files, truncated };
}

/** Read one linked-folder image an agent named, after checking the path itself. */
async function readAsset(root: string, path: string) {
  if (
    isAbsolute(path) ||
    path.split(/[\\/]/).some((part) => part === '..' || part.startsWith('.') || SKIP.has(part))
  )
    throw appError(
      'INVALID_INPUT',
      `${path}: use an image path relative to the linked folder, without hidden directories.`,
    );
  return imageInRepo(root, resolve(root, path));
}

export async function stageScreenshotAsset(
  staging: ScreenshotStaging,
  repoPath: string,
  path: string,
) {
  const image = await readAsset(await realpath(repoPath), path);
  return staging.stage(basename(path), image.bytes);
}

type OrderItem = { id: string } | { stagedId: string } | { path: string };

/**
 * Turn an agent's order (existing ids, staged ids, linked-folder paths) into a
 * screenshot order. Every path is read and size-checked before anything is
 * staged, and every problem is reported at once, with its file name, so a bad
 * choice leaves nothing behind and can be fixed in one go.
 */
export async function prepareScreenshotOrder(
  staging: ScreenshotStaging,
  repoPath: string | null,
  displayType: string,
  order: OrderItem[],
  /** Folders the user granted (ADR 0028), for full paths outside the linked folder. */
  granted?: () => Promise<{ folders: GrantedFolder[]; places: FolderPlaces }>,
): Promise<ScreenshotOrder> {
  const paths = order.flatMap((item) => ('path' in item ? [item.path] : []));
  if (paths.some((p) => !isAbsolute(p)) && !repoPath)
    throw appError('INVALID_INPUT', 'Link the app’s folder before choosing screenshot assets.');
  if (paths.some((p) => isAbsolute(p)) && !granted)
    throw appError('INVALID_INPUT', 'Use image paths relative to the app’s linked folder.');
  const repeated = paths.filter((p, i) => paths.indexOf(p) !== i);
  if (repeated.length > 0)
    throw appError('INVALID_INPUT', `Each screenshot can appear only once: ${repeated[0]}`);

  const root = repoPath ? await realpath(repoPath) : '';
  const grants = paths.some((p) => isAbsolute(p)) && granted ? await granted() : null;
  const read = async (path: string) => {
    if (!isAbsolute(path)) return readAsset(root, path);
    if (!grants) throw appError('INVALID_INPUT', `${path}: not in a granted folder.`);
    const real = await resolveGranted(grants.folders, path, grants.places);
    const grant = grants.folders.find((f) => real.startsWith(f.path + sep));
    if (!grant) throw appError('INVALID_INPUT', `${path}: not in a granted folder.`);
    return imageInRepo(grant.path, real);
  };
  const images = new Map<string, Awaited<ReturnType<typeof readAsset>>>();
  const problems: string[] = [];
  for (const path of paths) {
    try {
      const image = await read(path);
      const problem = screenshotSizeProblem(displayType, image.width, image.height);
      if (problem) problems.push(`${path}: ${problem}`);
      else images.set(path, image);
    } catch (err) {
      // Raw filesystem errors carry absolute paths; never pass them on (AGENTS.md §4).
      const missing =
        typeof err === 'object' && err !== null && 'code' in err && err.code === 'ENOENT';
      const message = missing ? 'No such file.' : toAppError(err).message;
      problems.push(message.startsWith(`${path}:`) ? message : `${path}: ${message}`);
    }
  }
  if (problems.length > 0) throw appError('INVALID_INPUT', problems.join('\n'));

  const prepared = [];
  for (const item of order) {
    if (!('path' in item)) prepared.push(item);
    else {
      const image = images.get(item.path);
      if (!image) throw appError('INVALID_INPUT', `${item.path}: not read`);
      const staged = await staging.stage(basename(item.path), image.bytes);
      prepared.push({ stagedId: staged.stagedId });
    }
  }
  return ScreenshotOrderSchema.parse(prepared);
}
