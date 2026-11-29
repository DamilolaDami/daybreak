import { z } from 'zod';
import { Timestamp } from './entities';

/**
 * What the store status watcher reads from App Store Connect on each pass.
 * Main reads it (it holds the key) and hands it to the worker, which keeps
 * the last one and works out what changed.
 */
export const StoreBuildStatusSchema = z.object({
  id: z.string().min(1),
  /** CFBundleShortVersionString, e.g. "2.1.0". */
  version: z.string().nullable(),
  /** CFBundleVersion, e.g. "118". */
  buildNumber: z.string(),
  processingState: z.string(),
  uploadedAt: Timestamp.nullable(),
});
export type StoreBuildStatus = z.infer<typeof StoreBuildStatusSchema>;

export const StoreVersionStatusSchema = z.object({
  id: z.string().min(1),
  versionString: z.string(),
  /** Apple's appStoreState, e.g. "IN_REVIEW". */
  state: z.string(),
});
export type StoreVersionStatus = z.infer<typeof StoreVersionStatusSchema>;

export const StoreStatusReadSchema = z.object({
  builds: z.array(StoreBuildStatusSchema).max(50),
  versions: z.array(StoreVersionStatusSchema).max(50),
});
export type StoreStatusRead = z.infer<typeof StoreStatusReadSchema>;

/** The kept snapshot: each version remembers when it entered its state. */
export const StoreStatusSnapshotSchema = z.object({
  appId: z.string(),
  checkedAt: Timestamp,
  builds: z.array(StoreBuildStatusSchema),
  versions: z.array(StoreVersionStatusSchema.extend({ since: Timestamp })),
  /** Builds a release plan was already drafted for, so a build is drafted once. */
  drafted: z.array(z.string()).max(200).default([]),
});
export type StoreStatusSnapshot = z.infer<typeof StoreStatusSnapshotSchema>;

/** The App Review phases worth telling the user about. */
export const ReviewPhaseSchema = z.enum(['waiting', 'in_review', 'approved', 'rejected', 'live']);
export type ReviewPhase = z.infer<typeof ReviewPhaseSchema>;

export const StoreTransitionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('build_processed'),
    appId: z.string(),
    buildId: z.string(),
    version: z.string().nullable(),
    buildNumber: z.string(),
  }),
  z.object({
    kind: z.literal('review'),
    appId: z.string(),
    versionId: z.string(),
    versionString: z.string(),
    from: ReviewPhaseSchema.nullable(),
    to: ReviewPhaseSchema,
  }),
]);
export type StoreTransition = z.infer<typeof StoreTransitionSchema>;

/** A version Apple rejected that is still waiting on the user. */
export const StoreRejectionSchema = z.object({
  appId: z.string(),
  versionId: z.string(),
  versionString: z.string(),
  state: z.string(),
  since: Timestamp,
});
export type StoreRejection = z.infer<typeof StoreRejectionSchema>;

// ── Weekly recap ────────────────────────────────────────────────────────

export const RecapAppSchema = z.object({
  appId: z.string(),
  name: z.string(),
  /** First-time downloads this week and the week before; null without sales reports. */
  downloads: z.object({ week: z.number().int(), previous: z.number().int() }).nullable(),
  reviews: z.number().int(),
  /** Average rating of this week's reviews; null with none. */
  rating: z.number().nullable(),
  replies: z.number().int(),
  /** Store changes applied this week (plan titles). */
  shipped: z.array(z.string()).max(20),
});
export type RecapApp = z.infer<typeof RecapAppSchema>;

export const WeeklyRecapSchema = z.object({
  generatedAt: Timestamp,
  /** Start of the week covered (7 days before generatedAt). */
  since: Timestamp,
  headline: z.string(),
  /** Plain sentences, most important first. */
  highlights: z.array(z.string()).max(8),
  totals: z.object({
    downloads: z.number().int().nullable(),
    previousDownloads: z.number().int().nullable(),
    reviews: z.number().int(),
    rating: z.number().nullable(),
    replies: z.number().int(),
    plansApplied: z.number().int(),
  }),
  apps: z.array(RecapAppSchema),
});
export type WeeklyRecap = z.infer<typeof WeeklyRecapSchema>;

// ── Your own changes (for chart markers and undo) ───────────────────────

export const AppliedChangeSchema = z.object({
  planId: z.string(),
  kind: z.string(),
  title: z.string(),
  /** When the last step went through. */
  at: Timestamp,
  /** UTC day of `at`, to line up with daily sales bars. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  steps: z.number().int(),
  /** Listing edits can be put back with one approval. */
  undoable: z.boolean(),
  /** Set when this plan is itself an undo of another one. */
  revertOf: z.string().nullable(),
});
export type AppliedChange = z.infer<typeof AppliedChangeSchema>;
