import { expect, it, vi } from 'vitest';
import { UPDATE_FEED_URL } from '@daybreak/contracts';
import { makeUpdateChecker, newerVersion } from './updates';
const release = {
  version: '0.3.0',
  platform: 'darwin',
  arch: 'arm64',
  publishedAt: 1,
  summary: 'A new release',
  downloadUrl:
    'https://github.com/DamilolaDami/daybreak-releases/releases/download/v0.3.0/Daybreak-0.3.0-arm64.dmg',
  sha256: 'a'.repeat(64),
};
const installer = () => ({
  supported: true,
  download: vi.fn<(version: string, progress: (percent: number) => void) => Promise<void>>(
    () => new Promise<void>(() => undefined),
  ),
  install: vi.fn(),
});
const response = (input: unknown) => new Response(JSON.stringify(input), { status: 200 });
it('compares numeric versions, includes stable upgrades from prereleases and never downgrades', () => {
  expect(newerVersion('0.2.10', '0.2.9')).toBe(true);
  expect(newerVersion('0.2.9', '0.2.10')).toBe(false);
  expect(newerVersion('0.2.0', '0.2.0')).toBe(false);
  expect(newerVersion('0.2.0', '0.2.0-beta.1')).toBe(true);
  expect(newerVersion('0.2.0', '0.3.0-beta.1')).toBe(false);
});
it('deduplicates requests, caches checks, supports explicit refresh and opens only the validated installer', async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => response(release));
  const native = installer();
  const updater = makeUpdateChecker({
    version: '0.2.0',
    platform: 'darwin',
    arch: 'arm64',
    fetch: fetcher,
    installer: native,
    canRestart: async () => true,
    now: () => 100,
  });
  const first = updater.check();
  const duplicate = updater.check();
  expect(duplicate).toBe(first);
  expect(await first).toMatchObject({ state: 'downloading', release });
  await updater.check();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledWith(
    UPDATE_FEED_URL,
    expect.objectContaining({
      headers: { Accept: 'application/json', 'User-Agent': 'Daybreak/0.2.0' },
    }),
  );
  await updater.download();
  expect(native.download).toHaveBeenCalledWith(release.version, expect.any(Function));
  await updater.check(true);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it.each([
  { ...release, downloadUrl: 'https://evil.example/install.dmg' },
  { ...release, version: '0.4.0' },
  { ...release, arch: 'x64' },
  { ...release, sha256: 'wrong' },
])('does not offer a malformed or redirected feed as an update', async (feed) => {
  const native = installer();
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(feed));
  const updater = makeUpdateChecker({
    version: '0.2.0',
    platform: 'darwin',
    arch: 'arm64',
    fetch: fetcher,
    installer: native,
    canRestart: async () => true,
  });
  expect(await updater.check()).toMatchObject({ state: 'error' });
  await expect(updater.download()).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  expect(native.download).not.toHaveBeenCalled();
});
it('reports network and unpublished-feed errors, bounds responses and does not repeatedly retry', async () => {
  let time = 100;
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 404 }));
  const updater = makeUpdateChecker({
    version: '0.2.0',
    platform: 'darwin',
    arch: 'arm64',
    fetch: fetcher,
    installer: installer(),
    canRestart: async () => true,
    now: () => time,
  });
  expect(await updater.check()).toMatchObject({
    state: 'error',
    message: expect.stringContaining('No public update'),
  });
  await updater.check();
  expect(fetcher).toHaveBeenCalledTimes(1);
  time += 5 * 60_000;
  fetcher.mockResolvedValueOnce(new Response('x'.repeat(40_000)));
  expect(await updater.check(true)).toMatchObject({ state: 'error' });
  fetcher.mockResolvedValueOnce(response(release));
  expect(await updater.check(true)).toMatchObject({ state: 'downloading' });
});
it('does not offer older releases or incompatible platform downloads', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(release));
  const supported = makeUpdateChecker({
    version: '0.4.0',
    platform: 'darwin',
    arch: 'arm64',
    fetch: fetcher,
    installer: installer(),
    canRestart: async () => true,
  });
  expect(await supported.check()).toMatchObject({ state: 'current' });
  const unsupported = makeUpdateChecker({
    version: '0.2.0',
    platform: 'darwin',
    arch: 'x64',
    fetch: fetcher,
    installer: installer(),
    canRestart: async () => true,
  });
  expect(await unsupported.check()).toMatchObject({ state: 'unsupported' });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it('reports progress, preserves ready state, and blocks restart until work is idle', async () => {
  let finish: () => void = () => undefined;
  let progress: (percent: number) => void = () => undefined;
  let idle = false;
  const native = installer();
  native.download.mockImplementation((_version, callback) => {
    progress = callback;
    return new Promise<void>((resolve) => {
      finish = resolve;
    });
  });
  const updater = makeUpdateChecker({
    version: '0.2.0',
    platform: 'darwin',
    arch: 'arm64',
    fetch: vi.fn<typeof fetch>().mockResolvedValue(response(release)),
    installer: native,
    canRestart: async () => idle,
  });
  await expect(updater.install()).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  expect(await updater.check()).toMatchObject({ state: 'downloading', percent: 0 });
  progress(47.2);
  expect(await updater.check(true)).toMatchObject({ state: 'downloading', percent: 47.2 });
  finish();
  await vi.waitFor(async () => expect(await updater.check()).toMatchObject({ state: 'ready' }));
  await expect(updater.install()).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  expect(native.install).not.toHaveBeenCalled();
  idle = true;
  expect(await updater.install()).toEqual({ restarting: true });
  expect(native.install).toHaveBeenCalledOnce();
});
it('keeps download failures retryable without automatically retrying them', async () => {
  const native = installer();
  native.download.mockRejectedValue(new Error('Untrusted native error'));
  const updater = makeUpdateChecker({
    version: '0.2.0',
    platform: 'darwin',
    arch: 'arm64',
    fetch: vi.fn<typeof fetch>().mockResolvedValue(response(release)),
    installer: native,
    canRestart: async () => true,
  });
  await updater.check();
  await vi.waitFor(async () => expect(await updater.check()).toMatchObject({ state: 'available' }));
  await updater.check();
  expect(native.download).toHaveBeenCalledOnce();
  await updater.download();
  expect(native.download).toHaveBeenCalledTimes(2);
});
