import { z } from 'zod';
import { ReviewSchema } from './entities';
import { SalesSetupSchema, SalesStoreSchema, SalesTotalsSchema } from './sales';

const Count = z.number().int().safe().nonnegative();
const Signed = z.number().int().safe();
export const ReleaseChangeSchema = z.enum([
  'pricing',
  'screenshots',
  'listing',
  'advertising',
  'paywall',
]);
export const ReleaseImpactInputSchema = z.object({
  appId: z.string().uuid(),
  store: SalesStoreSchema.default('app_store'),
  releasedOn: z.iso.date(),
  version: z.string().trim().min(1).max(64).optional(),
  windowDays: z.union([z.literal(7), z.literal(14), z.literal(28)]).default(7),
  changes: z.array(ReleaseChangeSchema).max(5).default([]),
});
export type ReleaseImpactInput = z.infer<typeof ReleaseImpactInputSchema>;
export const ReleaseReviewWindowSchema = z.object({
  count: Count,
  lowRated: Count,
  ratingTotal: Count,
  samples: z.array(ReviewSchema).max(5),
});
export type ReleaseReviewWindow = z.infer<typeof ReleaseReviewWindowSchema>;
const WindowSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  totals: SalesTotalsSchema,
  reviews: ReleaseReviewWindowSchema,
});
const DeltaSchema = z.object({
  before: Signed,
  after: Signed,
  change: Signed.nullable(),
  /** Null for missing reports, a zero/negative baseline, or incomplete money. */
  percentBasisPoints: Signed.nullable(),
});
export const ReleaseImpactSchema = z.object({
  input: ReleaseImpactInputSchema,
  appName: z.string(),
  setup: SalesSetupSchema,
  status: z.enum(['ready', 'incomplete', 'waiting', 'needs_setup']),
  before: WindowSchema,
  after: WindowSchema,
  downloads: DeltaSchema,
  updates: DeltaSchema.nullable(),
  refunds: DeltaSchema.nullable(),
  proceeds: z.array(z.object({ currency: z.string().regex(/^[A-Z]{3}$/), ...DeltaSchema.shape })),
  findings: z.array(z.string()),
  limitations: z.array(z.string()),
  hypotheses: z.array(
    z.object({ factor: ReleaseChangeSchema, detail: z.string(), check: z.string() }),
  ),
  /** Every day in both periods, oldest first, for the chart. Null downloads = no report. */
  days: z.array(
    z.object({
      date: z.iso.date(),
      period: z.enum(['before', 'after']),
      downloads: Count.nullable(),
      /** True for today or later: the store hasn't published it yet. */
      pending: z.boolean(),
    }),
  ),
  lastSyncedAt: z.number().int().nullable(),
  lastError: z.string().nullable(),
  analyzedAt: z.number().int(),
});
export type ReleaseImpact = z.infer<typeof ReleaseImpactSchema>;

/** A version and the first day it shows up, as a likely release day to compare around. */
export const ReleaseCandidateSchema = z.object({
  version: z.string(),
  /** First day in saved sales reports with units on this version, else its first synced review. */
  firstSeen: z.iso.date(),
  source: z.enum(['reports', 'reviews']),
  /** Units (reports) or reviews (reviews) seen for this version. */
  count: Count,
});
export type ReleaseCandidate = z.infer<typeof ReleaseCandidateSchema>;
export const ReleaseCandidatesInputSchema = z.object({
  appId: z.string().uuid(),
  store: SalesStoreSchema.default('app_store'),
});
