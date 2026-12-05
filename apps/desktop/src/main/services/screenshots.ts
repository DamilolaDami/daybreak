import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { BrowserWindow, dialog } from 'electron';
import {
  screenshotSizeProblem,
  type Plan,
  type ScreenshotOrder,
  type ScreenshotsView,
  type StagedShot,
} from '@daybreak/contracts';
import { buildScreenshotPlan, type ShotTarget } from '@daybreak/agent';
import { appError } from '@daybreak/core';
import { deviceLabel, md5Hex, readScreenshots } from '@daybreak/connector-app-store-connect';
import { ascClientFor } from './credentials';
import { appFor, type StoreSetupDeps } from './store-setup';

/** Apple's limit is 10 MB per screenshot; anything bigger is refused before staging. */
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 10;

/** PNG or JPEG pixel size from the file header, or null for anything else. */
export function imageSize(
  b: Buffer,
): { type: 'png' | 'jpeg'; width: number; height: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR')
    return { type: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1] ?? 0;
      const len = b.readUInt16BE(i + 2);
      // Start-of-frame markers carry the size (C4, C8 and CC are not frames).
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { type: 'jpeg', height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
      i += 2 + len;
    }
  }
  return null;
}

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');
export const stagedUrl = (id: string) => `daybreak-img://staged/${id}`;

/**
 * Screenshots picked in a native dialog. Each one is checked (PNG or JPEG,
 * size limit), copied into the staging folder under its SHA-256, and only
 * metadata goes back to the renderer. Plans refer to the file by that hash,
 * and the worker checks it again before uploading.
 */
export function makeScreenshotStaging(dir: string) {
  const names = new Map<string, string>();

  async function staged(id: string) {
    if (!/^[0-9a-f]{64}$/.test(id)) throw appError('INVALID_INPUT', 'Unknown screenshot file.');
    const bytes = await readFile(join(dir, id)).catch(() => null);
    if (!bytes || sha256(bytes) !== id)
      throw appError('NOT_FOUND', 'A picked screenshot is no longer available. Add it again.');
    const size = imageSize(bytes);
    if (!size) throw appError('INVALID_INPUT', 'A picked screenshot isn’t a PNG or JPEG.');
    return {
      bytes,
      ...size,
      fileName:
        names.get(id) ?? `screenshot-${id.slice(0, 8)}.${size.type === 'png' ? 'png' : 'jpg'}`,
    };
  }

  return {
    dir,
    staged,
    async stage(fileName: string, bytes: Buffer): Promise<StagedShot> {
      const size = imageSize(bytes);
      if (!size || bytes.length > MAX_BYTES)
        throw appError(
          'INVALID_INPUT',
          'Screenshots must be PNG or JPEG files no larger than 10 MB.',
        );
      const id = sha256(bytes);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, id), bytes);
      names.set(id, basename(fileName));
      return {
        stagedId: id,
        fileName: basename(fileName),
        width: size.width,
        height: size.height,
        size: bytes.length,
        previewUrl: stagedUrl(id),
      };
    },
    async pick(): Promise<{ files: StagedShot[]; skipped: string[] }> {
      const win = BrowserWindow.getFocusedWindow();
      const options: Electron.OpenDialogOptions = {
        title: 'Choose screenshots',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Screenshots', extensions: ['png', 'jpg', 'jpeg'] }],
      };
      const res = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);
      if (res.canceled) return { files: [], skipped: [] };
      await mkdir(dir, { recursive: true });
      const files: StagedShot[] = [];
      const skipped: string[] = [];
      for (const path of res.filePaths.slice(0, MAX_FILES)) {
        const fileName = basename(path);
        if ((await stat(path)).size > MAX_BYTES) {
          skipped.push(`${fileName}: larger than 10 MB`);
          continue;
        }
        const bytes = await readFile(path);
        const size = imageSize(bytes);
        if (!size) {
          skipped.push(`${fileName}: not a PNG or JPEG`);
          continue;
        }
        const id = sha256(bytes);
        await copyFile(path, join(dir, id));
        names.set(id, fileName);
        files.push({
          stagedId: id,
          fileName,
          width: size.width,
          height: size.height,
          size: bytes.byteLength,
          previewUrl: stagedUrl(id),
        });
      }
      for (const extra of res.filePaths.slice(MAX_FILES))
        skipped.push(`${basename(extra)}: 10 at a time`);
      return { files, skipped };
    },
  };
}
export type ScreenshotStaging = ReturnType<typeof makeScreenshotStaging>;

export async function screenshotsFor(
  deps: StoreSetupDeps,
  appId: string,
  which: 'next' | 'live',
  locale?: string,
): Promise<ScreenshotsView> {
  const app = await appFor(deps, appId);
  const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
  return readScreenshots(http, app.ascAppId, which, locale);
}

/** Read the set now and draft the plan that makes it match `order`. */
export async function draftScreenshotPlan(
  deps: StoreSetupDeps,
  staging: ScreenshotStaging,
  input: { appId: string; locale: string; displayType: string; order: ScreenshotOrder },
): Promise<Plan> {
  const app = await appFor(deps, input.appId);
  const view = await screenshotsFor(deps, input.appId, 'next', input.locale);
  if (!view.version || !view.localizationId || view.locale !== input.locale)
    throw appError(
      'NOT_FOUND',
      'There is no version being prepared in that language. Create one in App Store Connect first.',
    );
  const set = view.sets.find((s) => s.displayType === input.displayType);
  const next: ShotTarget[] = [];
  for (const o of input.order) {
    if ('id' in o) {
      next.push({
        kind: 'existing',
        id: o.id,
        fileName: set?.shots.find((s) => s.id === o.id)?.fileName ?? null,
      });
      continue;
    }
    const f = await staging.staged(o.stagedId);
    next.push({
      kind: 'new',
      stagedId: o.stagedId,
      fileName: f.fileName,
      md5: md5Hex(f.bytes),
      size: f.bytes.byteLength,
      width: f.width,
      height: f.height,
      warning: screenshotSizeProblem(input.displayType, f.width, f.height),
    });
  }
  return deps.createPlan(
    buildScreenshotPlan({
      appId: input.appId,
      appName: app.name,
      versionString: view.version.versionString,
      editable: view.version.editable,
      locale: view.locale,
      localizationId: view.localizationId,
      displayType: input.displayType,
      label: set?.label ?? deviceLabel(input.displayType),
      current: (set?.shots ?? []).map((s) => ({ id: s.id, fileName: s.fileName })),
      next,
    }),
  );
}
