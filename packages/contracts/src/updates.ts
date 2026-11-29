import { z } from 'zod';
import { ReleaseVersionSchema } from './releases';

export const UPDATE_REPOSITORY = 'DamilolaDami/daybreak-releases';
export const UPDATE_FEED_URL = `https://github.com/${UPDATE_REPOSITORY}/releases/latest/download/latest.json`;
const StableVersion = z.string().regex(/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/);
export const UpdateFeedSchema = z
  .object({
    version: StableVersion,
    platform: z.literal('darwin'),
    arch: z.literal('arm64'),
    publishedAt: z.number().int().nonnegative(),
    summary: z.string().trim().min(1).max(500),
    downloadUrl: z.url(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict()
  .superRefine((feed, context) => {
    const expected = `https://github.com/${UPDATE_REPOSITORY}/releases/download/v${feed.version}/Daybreak-${feed.version}-arm64.dmg`;
    if (feed.downloadUrl !== expected)
      context.addIssue({
        code: 'custom',
        message: 'Installer must match the release in the official distribution repository',
      });
  });
export type UpdateFeed = z.infer<typeof UpdateFeedSchema>;
const Checked = { currentVersion: ReleaseVersionSchema, checkedAt: z.number().int().nonnegative() };
export const UpdateStatusSchema = z.discriminatedUnion('state', [
  z.object({ ...Checked, state: z.literal('current') }),
  z.object({ ...Checked, state: z.literal('available'), release: UpdateFeedSchema }),
  z.object({
    ...Checked,
    state: z.literal('downloading'),
    release: UpdateFeedSchema,
    percent: z.number().min(0).max(100),
  }),
  z.object({ ...Checked, state: z.literal('ready'), release: UpdateFeedSchema }),
  z.object({ ...Checked, state: z.literal('error'), message: z.string().max(300) }),
  z.object({ ...Checked, state: z.literal('unsupported'), message: z.string().max(300) }),
]);
export type UpdateStatus = z.infer<typeof UpdateStatusSchema>;
