import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('electron', () => ({ BrowserWindow: {}, dialog: {} }));
import { makeScreenshotStaging } from './screenshots';
import {
  listScreenshotAssets,
  prepareScreenshotOrder,
  stageScreenshotAsset,
} from './screenshot-assets';
import { readdir } from 'node:fs/promises';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});
async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'daybreak-assets-'));
  dirs.push(dir);
  const repo = join(dir, 'repo');
  await mkdir(repo);
  const png = Buffer.alloc(33);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.write('IHDR', 12, 'latin1');
  png.writeUInt32BE(1290, 16);
  png.writeUInt32BE(2796, 20);
  await writeFile(join(repo, 'screen.png'), png);
  await writeFile(join(dir, 'private.png'), png);
  await symlink(join(dir, 'private.png'), join(repo, 'linked.png'));
  await mkdir(join(repo, '.hidden'));
  await writeFile(join(repo, '.hidden', 'key.png'), png);
  return { dir, repo, png, staging: makeScreenshotStaging(join(dir, 'staged')) };
}
describe('agent screenshot assets', () => {
  it('discovers regular images and stages immutable copies without a native dialog', async () => {
    const { repo, png, staging } = await setup();
    const assets = await listScreenshotAssets(repo);
    expect(assets.files).toEqual([
      expect.objectContaining({
        path: 'screen.png',
        fits: expect.arrayContaining(['APP_IPHONE_67']),
      }),
    ]);
    const staged = await stageScreenshotAsset(staging, repo, 'screen.png');
    await writeFile(join(repo, 'screen.png'), 'changed');
    expect((await staging.staged(staged.stagedId)).bytes).toEqual(png);
    expect(staged).toMatchObject({ width: 1290, height: 2796, fileName: 'screen.png' });
  });
  it('rejects escapes, absolute paths, symlinks, hidden files and invalid images', async () => {
    const { dir, repo, staging } = await setup();
    await writeFile(join(repo, 'invalid.png'), 'not a screenshot');
    for (const path of [
      '../private.png',
      join(dir, 'private.png'),
      'linked.png',
      '.hidden/key.png',
      'invalid.png',
    ]) {
      await expect(stageScreenshotAsset(staging, repo, path)).rejects.toThrow();
    }
  });
  it('lists slot-sized images before others', async () => {
    const { repo } = await setup();
    const icon = Buffer.alloc(33);
    icon.writeUInt32BE(0x89504e47, 0);
    icon.write('IHDR', 12, 'latin1');
    icon.writeUInt32BE(1024, 16);
    icon.writeUInt32BE(1024, 20);
    await writeFile(join(repo, 'a-icon.png'), icon);
    const { files } = await listScreenshotAssets(repo);
    expect(files.map((f) => [f.path, f.fits.length > 0])).toEqual([
      ['screen.png', true],
      ['a-icon.png', false],
    ]);
  });
  it('checks every path before staging, and names each problem', async () => {
    const { dir, repo, png, staging } = await setup();
    const small = Buffer.from(png);
    small.writeUInt32BE(1242, 16);
    small.writeUInt32BE(2688, 20);
    await writeFile(join(repo, 'old.png'), small);
    const attempt = prepareScreenshotOrder(staging, repo, 'APP_IPHONE_67', [
      { path: 'screen.png' },
      { path: 'old.png' },
      { path: 'missing.png' },
    ]);
    await expect(attempt).rejects.toThrow(/old\.png: 1242×2688[\s\S]*missing\.png: No such file/);
    // Nothing was staged: one bad file must not leave copies of the good ones behind.
    expect(await readdir(join(dir, 'staged')).catch(() => [])).toEqual([]);
  });
  it('stages valid paths and keeps existing screenshots in order', async () => {
    const { repo, staging } = await setup();
    const order = await prepareScreenshotOrder(staging, repo, 'APP_IPHONE_67', [
      { id: 'existing' },
      { path: 'screen.png' },
    ]);
    expect(order).toEqual([
      { id: 'existing' },
      { stagedId: expect.stringMatching(/^[0-9a-f]{64}$/) },
    ]);
    await expect(
      prepareScreenshotOrder(staging, repo, 'APP_IPHONE_67', [
        { path: 'screen.png' },
        { path: 'screen.png' },
      ]),
    ).rejects.toThrow('only once');
    await expect(
      prepareScreenshotOrder(staging, null, 'APP_IPHONE_67', [{ path: 'screen.png' }]),
    ).rejects.toThrow('Link the app’s folder');
  });
  it('takes full paths inside a granted folder, even with no linked folder', async () => {
    const { dir, staging } = await setup();
    const exports = await realpath(join(dir, 'repo'));
    const granted = async () => ({
      folders: [{ path: exports, name: 'repo', addedAt: 0 }],
      places: { home: '/nonexistent-home', userData: '/nonexistent-data' },
    });
    const order = await prepareScreenshotOrder(
      staging,
      null,
      'APP_IPHONE_67',
      [{ path: join(exports, 'screen.png') }],
      granted,
    );
    expect(order).toEqual([{ stagedId: expect.stringMatching(/^[0-9a-f]{64}$/) }]);
    await expect(
      prepareScreenshotOrder(
        staging,
        null,
        'APP_IPHONE_67',
        [{ path: join(await realpath(dir), 'private.png') }],
        granted,
      ),
    ).rejects.toThrow(/isn’t in a folder you granted/);
    await expect(
      prepareScreenshotOrder(staging, null, 'APP_IPHONE_67', [
        { path: join(exports, 'screen.png') },
      ]),
    ).rejects.toThrow('relative to the app’s linked folder');
  });
});
