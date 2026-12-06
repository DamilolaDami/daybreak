import { z } from 'zod';
import { PlanStatusSchema } from './entities';

/** A run of text in the brief's summary; `strong` runs are the numbers that matter. */
export const BriefRunSchema = z.object({ text: z.string(), strong: z.boolean().optional() });

/** Where a brief item takes the user. */
export const BriefTargetSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('reviews'), appId: z.string().nullable() }),
  z.object({ type: z.literal('plan'), planId: z.string() }),
  z.object({ type: z.literal('plans') }),
  z.object({ type: z.literal('crashes'), appId: z.string().nullable() }),
  z.object({
    type: z.literal('app'),
    appId: z.string(),
    tab: z.enum(['overview', 'builds', 'sales', 'aso', 'impact', 'reviews', 'subscriptions']),
  }),
  z.object({ type: z.literal('settings'), section: z.enum(['keys', 'general']) }),
]);
export type BriefTarget = z.infer<typeof BriefTargetSchema>;

export const BriefTaskSchema = z.object({
  id: z.string(),
  kind: z.enum([
    'unhappy_reviews',
    'reviews',
    'plan',
    'failed_plan',
    'downloads_drop',
    'crash',
    'setup',
    'rejection',
    'aso',
    'competitor',
  ]),
  title: z.string(),
  why: z.string(),
  action: z.string(),
  appId: z.string().nullable(),
  target: BriefTargetSchema,
  /** Higher is more urgent; the brief shows the top three. */
  score: z.number(),
});
export type BriefTask = z.infer<typeof BriefTaskSchema>;

export const BriefAppSchema = z.object({
  appId: z.string(),
  name: z.string(),
  /** One or two plain sentences about what changed for this app. */
  story: z.string(),
  newReviews: z.number().int(),
  /** First-time downloads on the latest reported day, and the 7-day daily average before it. */
  downloads: z
    .object({ latest: z.number().int(), average: z.number(), date: z.string() })
    .nullable(),
  /** 14 days of downloads, oldest first; null where no report. */
  trend: z.array(z.number().nullable()),
  mood: z.enum(['up', 'down', 'steady', 'quiet']),
});
export type BriefApp = z.infer<typeof BriefAppSchema>;

export const BriefWinSchema = z.object({
  appId: z.string(),
  appName: z.string(),
  rating: z.number().int(),
  title: z.string().nullable(),
  body: z.string(),
  author: z.string().nullable(),
});

export const DailyBriefSchema = z.object({
  generatedAt: z.number().int(),
  /** What the brief covers: since the previous brief, or the last 24 hours. */
  since: z.number().int(),
  headline: z.string(),
  summary: z.array(BriefRunSchema),
  top: z.array(BriefTaskSchema),
  /** Tasks beyond the top three, for "and N more". */
  more: z.number().int(),
  apps: z.array(BriefAppSchema),
  wins: z.array(BriefWinSchema),
  /** Apps and reviews left out by the user's mute rules. */
  muted: z.object({ apps: z.number().int(), shortReviews: z.number().int() }),
  /** Work drafted after the brief was written: one reply plan per review task. */
  prepared: z
    .array(
      z.object({
        taskId: z.string(),
        planId: z.string(),
        /** Replies in the plan. */
        count: z.number().int().nonnegative(),
        status: PlanStatusSchema,
      }),
    )
    .default([]),
});
export type DailyBrief = z.infer<typeof DailyBriefSchema>;

/** The user's brief preferences and mute rules. */
export const BriefRulesSchema = z.object({
  /** Local hour (0–23) the brief is written each day. */
  hour: z.number().int().min(0).max(23).default(8),
  notify: z.boolean().default(true),
  /** After the brief, draft replies for its review tasks as plans to approve. */
  prepareDrafts: z.boolean().default(true),
  /** A recap of the week every Friday afternoon. */
  weeklyRecap: z.boolean().default(true),
  /** Reviews with fewer words don't count as needing a reply (0 = off). */
  minReviewWords: z.number().int().min(0).max(50).default(0),
  /** Apps left out of the brief and notifications until a time (epoch ms). */
  mutedApps: z
    .array(z.object({ appId: z.string(), until: z.number().int() }))
    .max(200)
    .default([]),
});
export type BriefRules = z.infer<typeof BriefRulesSchema>;
export const BriefRulesPatchSchema = z.object({
  hour: z.number().int().min(0).max(23).optional(),
  notify: z.boolean().optional(),
  prepareDrafts: z.boolean().optional(),
  weeklyRecap: z.boolean().optional(),
  minReviewWords: z.number().int().min(0).max(50).optional(),
  mutedApps: z
    .array(z.object({ appId: z.string(), until: z.number().int() }))
    .max(200)
    .optional(),
});
