import { z } from 'zod';
import { TestCommandSchema } from './test-command';

/**
 * Build and upload (ADR 0023): how to build an app for one store. Only the
 * user sets this. Daybreak runs the command in a clean copy of the approved
 * commit, then uploads the file it made with the store key it already holds.
 */
const inside = (p: string) =>
  !p.startsWith('/') &&
  !p.includes('\\') &&
  p.split('/').every((s) => s !== '' && s !== '.' && s !== '..');
export const RepoPathSchema = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine(inside, 'Use a path inside the repo, like build/ios/ipa');

export const BuildStoreSchema = z.enum(['app_store', 'google_play']);
export type BuildStore = z.infer<typeof BuildStoreSchema>;
/** The file each store takes. */
export const BUILD_EXTENSION: Record<BuildStore, '.ipa' | '.aab'> = {
  app_store: '.ipa',
  google_play: '.aab',
};

export const ReleaseBuildSchema = z.object({
  argv: TestCommandSchema.shape.argv,
  cwd: TestCommandSchema.shape.cwd,
  timeoutMinutes: z.number().int().min(1).max(90).default(45),
  /** The .ipa or .aab, or the folder it lands in (the newest one is used). */
  artifact: RepoPathSchema,
  /**
   * Files git ignores that the build needs, such as android/key.properties.
   * Copied from your checkout into the build copy, and deleted after.
   */
  copyFiles: z.array(RepoPathSchema).max(10).default([]),
});
export type ReleaseBuild = z.infer<typeof ReleaseBuildSchema>;

export const ReleaseBuildsSchema = z.object({
  app_store: ReleaseBuildSchema.nullable(),
  google_play: ReleaseBuildSchema.nullable(),
});
export type ReleaseBuilds = z.infer<typeof ReleaseBuildsSchema>;

export const BUILD_UPLOAD_STEP = 'release.build.upload';
export const BuildUploadStepSchema = z.object({
  store: BuildStoreSchema,
  /** The commit the user approved; the build stops if HEAD moved. */
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  build: ReleaseBuildSchema,
  /** Google Play: release notes for the internal track (en-US). */
  notes: z.string().trim().max(500).optional(),
});
export type BuildUploadStep = z.infer<typeof BuildUploadStepSchema>;

export const releaseBuildContract = {
  /** The app's build settings and what its repo suggests. */
  'apps.releaseBuilds': {
    input: z.object({ appId: z.string().uuid() }),
    output: z.object({
      builds: ReleaseBuildsSchema,
      suggestions: z.array(
        z.object({ store: BuildStoreSchema, build: ReleaseBuildSchema, source: z.string() }),
      ),
    }),
  },
  /** Set (or clear with null) how to build for one store. Only the user does this. */
  'apps.setReleaseBuild': {
    input: z.object({
      appId: z.string().uuid(),
      store: BuildStoreSchema,
      build: ReleaseBuildSchema.nullable(),
    }),
    output: ReleaseBuildsSchema,
  },
} as const;
