import { z } from 'zod';
import { Timestamp } from './entities';

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const StorefrontSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z]{2}$/, 'Use a two-letter storefront like "us"');

/**
 * Where App Store analytics stands for an app: no App Store key, reports not
 * turned on yet, turned on and waiting for Apple's first reports, or ready.
 */
export const FunnelSetupSchema = z.enum(['needs_asc', 'off', 'waiting', 'ready']);

export const FunnelCountsSchema = z.object({
  impressions: z.number().int().nonnegative(),
  pageViews: z.number().int().nonnegative(),
  /** Taps on Get from the store (first downloads and redownloads). */
  gets: z.number().int().nonnegative(),
});

/** The App Store funnel for one app: impressions → product page views → Get taps. */
export const AsoFunnelSchema = z.object({
  setup: FunnelSetupSchema,
  /** Oldest first, every day in the range; null where Apple has no report yet. */
  days: z.array(z.object({ date: Day, counts: FunnelCountsSchema.nullable() })),
  totals: FunnelCountsSchema,
  previous: FunnelCountsSchema,
  /** Per traffic source ("App Store search", "App Store browse", …), biggest first. */
  sources: z.array(FunnelCountsSchema.extend({ source: z.string() })),
  daysAvailable: z.number().int().nonnegative(),
  lastSyncedAt: Timestamp.nullable(),
  lastError: z.string().nullable(),
});
export type AsoFunnel = z.infer<typeof AsoFunnelSchema>;

export const RankedAppSchema = z.object({
  id: z.string(),
  name: z.string(),
  rating: z.number().nullable(),
  ratings: z.number().int().nonnegative(),
});
export type RankedApp = z.infer<typeof RankedAppSchema>;

export const KeywordRankSchema = z.object({
  keyword: z.string(),
  /** Today's (or the latest) position; null = not in the top 200. */
  rank: z.number().int().positive().nullable(),
  /** Positions gained over the last 7 days (positive = better); null if unknown. */
  change: z.number().int().nullable(),
  checkedOn: Day.nullable(),
  /** Oldest first, up to 30 days. */
  history: z.array(z.object({ date: Day, rank: z.number().int().positive().nullable() })),
  /** The top results for this search, as App Store search shows them. */
  top: z.array(RankedAppSchema).max(10),
});
export type KeywordRank = z.infer<typeof KeywordRankSchema>;

export const AsoKeywordsSchema = z.object({
  country: StorefrontSchema,
  keywords: z.array(KeywordRankSchema),
  /** Apps that show up most across your keywords, most frequent first. */
  competitors: z.array(RankedAppSchema.extend({ appearances: z.number().int() })).max(10),
  checking: z.boolean(),
  lastError: z.string().nullable(),
});
export type AsoKeywords = z.infer<typeof AsoKeywordsSchema>;

export const KeywordSchema = z.string().trim().toLowerCase().min(1).max(60);
export const TrackedKeywordsSchema = z.object({
  country: StorefrontSchema.default('us'),
  keywords: z.array(KeywordSchema).max(25).default([]),
});
export type TrackedKeywords = z.infer<typeof TrackedKeywordsSchema>;
