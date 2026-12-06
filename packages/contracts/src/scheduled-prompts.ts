import { z } from 'zod';

/**
 * Scheduled prompts: an agent task the user writes once ("Every Monday,
 * draft replies to 1–2★ reviews") that runs on its own. It can only draft:
 * every change it proposes waits in Plans for the user's approval.
 */
export const ScheduleCadenceSchema = z.object({
  every: z.enum(['day', 'weekday', 'week']),
  /** For "week": 0 = Sunday … 6 = Saturday. */
  weekday: z.number().int().min(0).max(6).default(1),
  /** Local hour, 0–23. */
  hour: z.number().int().min(0).max(23).default(9),
});
export type ScheduleCadence = z.infer<typeof ScheduleCadenceSchema>;

export const ScheduledPromptDraftSchema = z.object({
  prompt: z.string().trim().min(3).max(1_000),
  /** The app it is about, or null for all apps. */
  appId: z.string().uuid().nullable().default(null),
  engine: z.enum(['claude', 'codex']).default('claude'),
  cadence: ScheduleCadenceSchema,
  enabled: z.boolean().default(true),
});
export type ScheduledPromptDraft = z.infer<typeof ScheduledPromptDraftSchema>;

export const ScheduledRunSchema = z.object({
  at: z.number().int(),
  status: z.enum(['running', 'drafted', 'nothing', 'failed', 'skipped']),
  /** The agent's closing summary, or why it didn't run. */
  summary: z.string().max(2_000),
  planIds: z.array(z.string()).max(20),
});
export type ScheduledRun = z.infer<typeof ScheduledRunSchema>;

export const ScheduledPromptSchema = ScheduledPromptDraftSchema.extend({
  id: z.string().uuid(),
  createdAt: z.number().int(),
  lastRun: ScheduledRunSchema.nullable(),
  /** When it runs next (epoch ms), or null while it is turned off. */
  nextRunAt: z.number().int().nullable(),
});
export type ScheduledPrompt = z.infer<typeof ScheduledPromptSchema>;

export const MAX_SCHEDULED_PROMPTS = 20;

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;

/** "Every Monday at 9 AM", "Every weekday at 8 AM", "Every day at 6 PM". */
export function describeCadence(c: ScheduleCadence): string {
  const when =
    c.every === 'day'
      ? 'Every day'
      : c.every === 'weekday'
        ? 'Every weekday'
        : `Every ${WEEKDAYS[c.weekday] ?? 'Monday'}`;
  return `${when} at ${hourLabel(c.hour)}`;
}

export const scheduledPromptContract = {
  'schedules.list': {
    input: z.object({}).default({}),
    output: z.object({ schedules: z.array(ScheduledPromptSchema) }),
  },
  /** Add or change one scheduled prompt. Only the user does this, never an agent. */
  'schedules.save': {
    input: z.object({ id: z.string().uuid().nullable(), draft: ScheduledPromptDraftSchema }),
    output: ScheduledPromptSchema,
  },
  'schedules.remove': {
    input: z.object({ id: z.string().uuid() }),
    output: z.object({ ok: z.literal(true) }),
  },
  /** Run one now instead of waiting for its time. Drafts only, like any run. */
  'schedules.runNow': {
    input: z.object({ id: z.string().uuid() }),
    output: z.object({ started: z.boolean(), reason: z.string().nullable() }),
  },
} as const;
