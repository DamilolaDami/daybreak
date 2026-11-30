import { z } from 'zod';

export const ShotSchema = z.object({
  id: z.string(),
  fileName: z.string().nullable(),
  checksum: z.string().nullable(),
  url: z.string().nullable(),
  state: z.string().nullable(),
});
export type Shot = z.infer<typeof ShotSchema>;

export const ScreenshotSetSchema = z.object({
  id: z.string(),
  displayType: z.string(),
  label: z.string(),
  shots: z.array(ShotSchema),
});
export type ScreenshotSet = z.infer<typeof ScreenshotSetSchema>;

export const ScreenshotsViewSchema = z.object({
  version: z
    .object({ id: z.string(), versionString: z.string(), state: z.string(), editable: z.boolean() })
    .nullable(),
  localizations: z.array(z.object({ id: z.string(), locale: z.string() })),
  locale: z.string().nullable(),
  localizationId: z.string().nullable(),
  sets: z.array(ScreenshotSetSchema),
});
export type ScreenshotsView = z.infer<typeof ScreenshotsViewSchema>;

/** A file the user picked, copied into Daybreak's staging folder (named by its SHA-256). */
export const StagedShotSchema = z.object({
  stagedId: z.string().regex(/^[0-9a-f]{64}$/),
  fileName: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  size: z.number().int().positive(),
  /** `daybreak-img://staged/<id>`, for previews. */
  previewUrl: z.string(),
});
export type StagedShot = z.infer<typeof StagedShotSchema>;

/** The set as the user wants it, in order: existing screenshots by id, new files by staged id. */
export const ScreenshotOrderSchema = z
  .array(
    z.union([
      z.object({ id: z.string().min(1) }),
      z.object({ stagedId: z.string().regex(/^[0-9a-f]{64}$/) }),
    ]),
  )
  .max(10, 'Apple allows at most 10 screenshots per device size')
  .refine(
    (order) =>
      new Set(
        order.map((entry) => ('id' in entry ? `existing:${entry.id}` : `new:${entry.stagedId}`)),
      ).size === order.length,
    'Each screenshot can appear only once',
  );
export type ScreenshotOrder = z.infer<typeof ScreenshotOrderSchema>;
