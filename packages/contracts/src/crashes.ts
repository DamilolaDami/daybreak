import { z } from 'zod';

const Count = z.number().int().safe().nonnegative();

/** Where Sentry lives: sentry.io (US), the EU region, or a self-hosted HTTPS URL. */
export const SentryBaseUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((u) => {
    try {
      const url = new URL(u);
      return url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/';
    } catch {
      return false;
    }
  }, 'Use an https:// address with no path, e.g. https://sentry.io')
  .default('https://sentry.io');

/** Shape check only; Sentry itself is the real verification. */
export const SentryTokenInputSchema = z
  .string()
  .trim()
  .min(20, 'Paste a Sentry auth token')
  .max(400)
  .regex(/^[A-Za-z0-9_=+./-]+$/, 'That doesn’t look like a Sentry auth token');

export const SentryConnectInputSchema = z.object({
  token: SentryTokenInputSchema,
  baseUrl: SentryBaseUrlSchema,
});

export const SentryProjectSchema = z.object({
  org: z.string(),
  orgName: z.string(),
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  platform: z.string().nullable(),
});
export type SentryProject = z.infer<typeof SentryProjectSchema>;

/** Which Sentry project an app reports to (null = not linked). */
export const SentryLinkSchema = z.object({
  appId: z.string().uuid(),
  project: SentryProjectSchema.pick({ org: true, id: true, slug: true, name: true }).nullable(),
});
export type SentryLink = z.infer<typeof SentryLinkSchema>;

export const CrashSignalSchema = z.enum(['spike', 'new', 'regressed', 'steady']);
export type CrashSignal = z.infer<typeof CrashSignalSchema>;

/** One synced Sentry issue, with the numbers triage needs. */
export const CrashIssueSchema = z.object({
  id: z.string(),
  appId: z.string(),
  source: z.literal('sentry'),
  externalId: z.string(),
  shortId: z.string(),
  title: z.string(),
  culprit: z.string().nullable(),
  level: z.string(),
  /** Sentry's own page for the issue (https only). */
  permalink: z.string().nullable(),
  firstSeen: z.number().int(),
  lastSeen: z.number().int(),
  /** Events in the last 24 hours, and the median of the 7 days before. */
  events24h: Count,
  median7d: Count,
  /** Events per day, oldest first (14 days). */
  daily: z.array(Count).max(31),
  users: Count,
  /** First release Sentry saw it in, when known. */
  release: z.string().nullable(),
  status: z.enum(['unresolved', 'resolved', 'ignored']),
  signal: CrashSignalSchema,
  syncedAt: z.number().int(),
});
export type CrashIssue = z.infer<typeof CrashIssueSchema>;

export const CrashListSchema = z.object({
  setup: z.enum(['ready', 'no_key', 'not_linked']),
  project: SentryLinkSchema.shape.project,
  issues: z.array(CrashIssueSchema),
  lastSyncedAt: z.number().int().nullable(),
  lastError: z.string().nullable(),
});
export type CrashList = z.infer<typeof CrashListSchema>;

/** Crashes across every app, for the sidebar's Crashes view. */
export const CrashOverviewSchema = z.object({
  setup: z.enum(['ready', 'no_key', 'not_linked']),
  /** Apps with a linked Sentry project, and apps without one. */
  linked: z.array(z.object({ appId: z.string(), project: SentryLinkSchema.shape.project })),
  unlinked: z.array(z.string()),
  issues: z.array(CrashIssueSchema).max(300),
  lastSyncedAt: z.number().int().nullable(),
  lastError: z.string().nullable(),
});
export type CrashOverview = z.infer<typeof CrashOverviewSchema>;
