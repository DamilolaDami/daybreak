import { z } from 'zod';

/**
 * Ship a release (ADR 0026): one plan from a commit to App Review or a
 * production rollout. Later steps act on what the upload step reported, so
 * they carry its step id instead of a build that doesn't exist yet.
 */
export const SHIP_STEP = {
  /** Wait for Apple to process the uploaded build, then attach it to the version. */
  attach: 'asc.ship.attach',
  /** Release the uploaded bundle to a share of production users. */
  promote: 'play.ship.promote',
} as const;

export const ShipAttachStepSchema = z.object({
  versionString: z.string().regex(/^\d+(\.\d+){0,2}$/),
  uploadStepId: z.string().uuid(),
  usesNonExemptEncryption: z.boolean(),
  /** The version's build when the plan was drafted; attaching refuses if it changed. */
  expectedCurrentBuildId: z.string().nullable(),
  waitMinutes: z.number().int().min(5).max(90).default(60),
});
export type ShipAttachStep = z.infer<typeof ShipAttachStepSchema>;

export const ShipPromoteStepSchema = z.object({
  uploadStepId: z.string().uuid(),
  /** Share of production users, (0, 1]; 1 releases to everyone. */
  userFraction: z.number().gt(0).max(1),
  notes: z.string().trim().max(500).optional(),
});
export type ShipPromoteStep = z.infer<typeof ShipPromoteStepSchema>;

/** What a build upload step reports, read back by the steps after it. */
export const UploadResultSchema = z.object({
  uploaded: z.boolean(),
  note: z.string(),
  /** App Store: CFBundleShortVersionString and CFBundleVersion from the .ipa. */
  version: z.string().nullable().optional(),
  buildNumber: z.string().nullable().optional(),
  /** Google Play: the bundle's version code. */
  versionCode: z.number().int().optional(),
});
export type UploadResult = z.infer<typeof UploadResultSchema>;
