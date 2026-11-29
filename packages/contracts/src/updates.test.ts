import { expect, it } from 'vitest';
import { UpdateFeedSchema } from './updates';
it('only accepts the matching stable signed installer in the public distribution repository', () => {
  const feed = {
    version: '0.2.0',
    platform: 'darwin',
    arch: 'arm64',
    publishedAt: 1,
    summary: 'New version',
    sha256: 'a'.repeat(64),
    downloadUrl:
      'https://github.com/DamilolaDami/daybreak-releases/releases/download/v0.2.0/Daybreak-0.2.0-arm64.dmg',
  };
  expect(UpdateFeedSchema.parse(feed)).toEqual(feed);
  expect(UpdateFeedSchema.safeParse({ ...feed, version: '0.2.0-beta.1' }).success).toBe(false);
  expect(
    UpdateFeedSchema.safeParse({
      ...feed,
      downloadUrl: 'https://github.com/other/repo/releases/download/v0.2.0/app.dmg',
    }).success,
  ).toBe(false);
  expect(
    UpdateFeedSchema.safeParse({ ...feed, downloadUrl: feed.downloadUrl + '?token=secret' })
      .success,
  ).toBe(false);
});
