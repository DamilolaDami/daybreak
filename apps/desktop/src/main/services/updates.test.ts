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
  const openExternal = vi.fn(async () => undefined);
  const updater = makeUpdateChecker({
    version: '0.2.0',
    platform: 'darwin',
    arch: 'arm64',
    fetch: fetcher,
    openExternal,
    now: () => 100,
  });
  const first = updater.check();
  const duplicate = updater.check();
  expect(duplicate).toBe(first);
  expect(await first).toMatchObject({ state: 'available', release });
  await updater.check();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledWith(
    UPDATE_FEED_URL,
    expect.objectContaining({
      headers: { Accept: 'application/json', 'User-Agent': 'Daybreak/0.2.0' },
    }),
  );
  await updater.download();
  expect(openExternal).toHaveBeenCalledWith(release.downloadUrl);
  await updater.check(true);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it.each([
  { ...release, downloadUrl: 'https://evil.example/install.dmg' },
  { ...release, version: '0.4.0' },
  { ...release, arch: 'x64' },
  { ...release, sha256: 'wrong' },
])('does not offer a malformed or redirected feed as an update', async (feed) => {
  const openExternal = vi.fn();
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(feed));
  const updater = makeUpdateChecker({
    version: '0.2.0',
    platform: 'darwin',
    arch: 'arm64',
    fetch: fetcher,
    openExternal,
  });
  expect(await updater.check()).toMatchObject({ state: 'error' });
  await expect(updater.download()).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  expect(openExternal).not.toHaveBeenCalled();
});
it('reports network and unpublished-feed errors, bounds responses and does not repeatedly retry', async () => {
  let time = 100;
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 404 }));
  const updater = makeUpdateChecker({
    version: '0.2.0',
    platform: 'darwin',
    arch: 'arm64',
    fetch: fetcher,
    openExternal: vi.fn(),
    now: () => time,
  });
  expect(await updater.check()).toMatchObject({
    state: 'error',
    message: expect.stringContaining('No public update'),
  });
  await updater.check();
  expect(fetcher).toHaveBeenCalledTimes(1);
  time += 5 * 60_000;
  fetcher.mockResolvedValueOnce(response(release));
  expect(await updater.check()).toMatchObject({ state: 'available' });
  fetcher.mockResolvedValueOnce(new Response('x'.repeat(40_000)));
  expect(await updater.check(true)).toMatchObject({ state: 'error' });
});
it('does not offer older releases or incompatible platform downloads', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(release));
  const supported = makeUpdateChecker({
    version: '0.4.0',
    platform: 'darwin',
    arch: 'arm64',
    fetch: fetcher,
    openExternal: vi.fn(),
  });
  expect(await supported.check()).toMatchObject({ state: 'current' });
  const unsupported = makeUpdateChecker({
    version: '0.2.0',
    platform: 'darwin',
    arch: 'x64',
    fetch: fetcher,
    openExternal: vi.fn(),
  });
  expect(await unsupported.check()).toMatchObject({ state: 'unsupported' });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
