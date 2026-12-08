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
  /** Apple's CDN artwork URL; ranks saved before icons were kept have none. */
  iconUrl: z.string().url().nullable().default(null),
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

// ── Listing audit and keyword ideas ─────────────────────────────────────

export const AuditFindingSchema = z.object({
  id: z.string(),
  /** fix: costs you rankings or conversion now; improve: room to do better; ok: checked and fine. */
  severity: z.enum(['fix', 'improve', 'ok']),
  field: z.enum(['name', 'subtitle', 'keywords', 'promotionalText', 'screenshots']),
  title: z.string(),
  detail: z.string(),
});
export type AuditFinding = z.infer<typeof AuditFindingSchema>;

export const ListingAuditSchema = z.object({
  /** Which version's text was checked. */
  version: z.enum(['live', 'next']).nullable(),
  findings: z.array(AuditFindingSchema),
  /** Characters used of Apple's limits. */
  usage: z.object({
    name: z.number().int(),
    subtitle: z.number().int(),
    keywords: z.number().int(),
  }),
  /** Each keyword as it is now, and why it's wasted (null = earning its place). */
  terms: z.array(
    z.object({ term: z.string(), waste: z.enum(['in_name', 'duplicate']).nullable() }),
  ),
  /** The keyword field with wasted characters removed, when that changes anything. */
  cleanedKeywords: z.string().nullable(),
  /** Whether the cleaned keywords can be proposed now (a version is being prepared). */
  canApply: z.boolean(),
});
export type ListingAudit = z.infer<typeof ListingAuditSchema>;

export const KeywordIdeaSchema = z.object({
  term: z.string(),
  source: z.enum(['starter', 'near_miss', 'competitors', 'reviews']),
  /** Why it's suggested, in a sentence. */
  why: z.string(),
  /** Current rank for near misses. */
  rank: z.number().int().positive().nullable(),
  tracked: z.boolean(),
});
export type KeywordIdea = z.infer<typeof KeywordIdeaSchema>;

export const ExperimentSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Apple's state, e.g. PREPARE_FOR_SUBMISSION, APPROVED, COMPLETED, STOPPED. */
  state: z.string(),
  trafficProportion: z.number().int().nullable(),
  startDate: Timestamp.nullable(),
  endDate: Timestamp.nullable(),
  treatments: z.array(z.string()),
});
export type Experiment = z.infer<typeof ExperimentSchema>;

export const AsoInsightsSchema = z.object({
  audit: ListingAuditSchema.nullable(),
  ideas: z.array(KeywordIdeaSchema),
  experiments: z.array(ExperimentSchema),
  /** Parts that couldn't be read (e.g. no App Store key), in words. */
  notes: z.array(z.string()),
});
export type AsoInsights = z.infer<typeof AsoInsightsSchema>;

// ── Across all apps ─────────────────────────────────────────────────────

export const AsoOverviewSchema = z.object({
  apps: z.array(
    z.object({
      appId: z.string(),
      name: z.string(),
      setup: FunnelSetupSchema,
      totals: FunnelCountsSchema,
      previous: FunnelCountsSchema,
      daysAvailable: z.number().int(),
      trackedKeywords: z.number().int(),
    }),
  ),
  /** Biggest 7-day rank moves across every app's tracked terms. */
  movers: z.array(
    z.object({
      appId: z.string(),
      appName: z.string(),
      keyword: z.string(),
      rank: z.number().int().positive().nullable(),
      change: z.number().int(),
    }),
  ),
  /** Competitors ranking in the top 10 for more than one of your apps. */
  sharedCompetitors: z.array(
    RankedAppSchema.extend({ appIds: z.array(z.string()), appearances: z.number().int() }),
  ),
});
export type AsoOverview = z.infer<typeof AsoOverviewSchema>;

/** What the brief raises about search: a tracked term falling, or conversion dropping. */
export const AsoAlertSchema = z.object({
  appId: z.string(),
  kind: z.enum(['rank_drop', 'conversion_drop']),
  title: z.string(),
  why: z.string(),
  /** Bigger is worse. */
  severity: z.number(),
});
export type AsoAlert = z.infer<typeof AsoAlertSchema>;

// ── Did it work? (before and after an applied change) ───────────────────

export const ImpactVerdictSchema = z.enum(['better', 'worse', 'flat', 'too_early', 'no_data']);
export type ImpactVerdict = z.infer<typeof ImpactVerdictSchema>;

export const ImpactMetricSchema = z.object({
  key: z.enum(['impressions', 'pageViewRate', 'conversion', 'gets']),
  /** Per-day average for counts, a 0–1 rate for rates; null when there's nothing to compare. */
  before: z.number().nonnegative().nullable(),
  after: z.number().nonnegative().nullable(),
  /** Relative change (0.12 = 12% up); null when either side is missing or zero. */
  change: z.number().nullable(),
});
export type ImpactMetric = z.infer<typeof ImpactMetricSchema>;

export const RankMoveSchema = z.object({
  keyword: z.string(),
  /** null = not in the top 200. */
  before: z.number().int().positive().nullable(),
  after: z.number().int().positive().nullable(),
});

export const ChangeImpactSchema = z.object({
  planId: z.string(),
  kind: z.string(),
  title: z.string(),
  at: Timestamp,
  date: Day,
  verdict: ImpactVerdictSchema,
  /** Days with an analytics report on each side of the change. */
  daysBefore: z.number().int().nonnegative(),
  daysAfter: z.number().int().nonnegative(),
  metrics: z.array(ImpactMetricSchema),
  /** Tracked keywords, the week before vs the latest check; null when none are tracked. */
  ranks: z
    .object({
      improved: z.number().int().nonnegative(),
      worse: z.number().int().nonnegative(),
      same: z.number().int().nonnegative(),
      movers: z.array(RankMoveSchema).max(3),
    })
    .nullable(),
  /** Another applied change lands inside this one's "after" window. */
  overlaps: z.boolean(),
  /** One sentence on what to keep in mind when reading this (e.g. text waits for a release). */
  note: z.string().nullable(),
});
export type ChangeImpact = z.infer<typeof ChangeImpactSchema>;

export const AsoImpactSchema = z.object({
  setup: FunnelSetupSchema,
  /** Newest first. */
  changes: z.array(ChangeImpactSchema).max(10),
});
export type AsoImpact = z.infer<typeof AsoImpactSchema>;

// ── Apple Ads search popularity (optional, ADR 0027) ────────────────────

export const TermPopularitySchema = z.object({
  term: z.string(),
  /** 1–5, as Apple Ads shows it; null = below Apple's top 500 for every genre. */
  popularity: z.number().int().min(1).max(5).nullable(),
  /** 1–100 across the whole storefront. */
  score: z.number().int().min(1).max(100).nullable(),
  rankInGenre: z.number().int().positive().nullable(),
  genre: z.string().nullable(),
});
export type TermPopularity = z.infer<typeof TermPopularitySchema>;

export const AsoPopularitySchema = z.object({
  /** False when no Apple Ads key is saved: the UI offers setup, never requires it. */
  connected: z.boolean(),
  country: StorefrontSchema,
  /** The Sunday after the week Apple measured. */
  week: Day.nullable(),
  terms: z.array(TermPopularitySchema),
  error: z.string().nullable(),
});
export type AsoPopularity = z.infer<typeof AsoPopularitySchema>;
