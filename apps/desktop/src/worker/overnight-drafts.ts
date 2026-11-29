import { z } from 'zod';
import {
  DailyBriefSchema,
  type AppEvent,
  type DailyBrief,
  type Plan,
  type PlanSummary,
  type Review,
} from '@daybreak/contracts';
import { toAppError } from '@daybreak/core';
import type { SettingsRepo } from '@daybreak/db';
import { briefRules } from './daily-brief';

export const DRAFTS_JOB = 'brief.drafts';
export const DRAFTS_KEY = 'brief.drafts';
/** Replies drafted per review task; more than this is a job for the inbox. */
const PER_TASK = 5;
const LATEST = 'brief.latest';
const PREPARED = 'brief.prepared';

const PreparedSchema = z.object({
  generatedAt: z.number().int(),
  items: z.array(z.object({ taskId: z.string(), planId: z.string(), count: z.number().int() })),
  error: z.string().nullable().default(null),
});

interface Deps {
  settings: SettingsRepo;
  reviews: {
    list(q: { status?: 'new'; appId?: string; cursor: null; limit: number }): { items: Review[] };
  };
  workflow: { prepareReplies(appId: string, reviewIds: string[]): Promise<Plan | null> };
  emit(e: AppEvent): void;
}

const words = (r: Review) =>
  `${r.title ?? ''} ${r.body}`.trim().split(/\s+/).filter(Boolean).length;

/**
 * After the brief, draft the replies its review tasks ask for and bundle them
 * into one plan per app. Plans stay drafts: nothing is posted until approved.
 * Idempotent per brief, so a retry never drafts a task twice.
 */
export async function prepareBriefDrafts(deps: Deps) {
  const brief = deps.settings.get(LATEST, DailyBriefSchema);
  const rules = briefRules(deps.settings);
  if (!brief || !rules.prepareDrafts) return;
  const saved = deps.settings.get(PREPARED, PreparedSchema);
  const record =
    saved?.generatedAt === brief.generatedAt
      ? saved
      : { generatedAt: brief.generatedAt, items: [], error: null };
  let made = 0;
  try {
    for (const task of brief.top) {
      if (!task.appId || (task.kind !== 'unhappy_reviews' && task.kind !== 'reviews')) continue;
      if (record.items.some((i) => i.taskId === task.id)) continue;
      const unhappy = task.kind === 'unhappy_reviews';
      const ids = deps.reviews
        .list({ status: 'new', appId: task.appId, cursor: null, limit: 100 })
        .items.filter((r) => (unhappy ? r.rating <= 2 : r.rating >= 3))
        .filter((r) => rules.minReviewWords === 0 || words(r) >= rules.minReviewWords)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, PER_TASK)
        .map((r) => r.id);
      const plan = await deps.workflow.prepareReplies(task.appId, ids);
      if (!plan) continue;
      record.items.push({ taskId: task.id, planId: plan.id, count: plan.steps.length });
      deps.settings.set(PREPARED, record);
      made++;
    }
    record.error = null;
  } catch (err) {
    // Usually the model or the monthly cap; what was drafted so far stays.
    record.error = toAppError(err).message;
  }
  deps.settings.set(PREPARED, record);
  deps.emit({ type: 'brief.prepared', plans: made, error: record.error });
}

/** The brief with what was prepared for it, and each plan's current status. */
export function withPrepared(
  brief: DailyBrief,
  settings: Pick<SettingsRepo, 'get'>,
  plans: { list(q: object): PlanSummary[] },
): DailyBrief {
  const record = settings.get(PREPARED, PreparedSchema);
  if (!record || record.generatedAt !== brief.generatedAt || record.items.length === 0)
    return { ...brief, prepared: [] };
  const all = plans.list({});
  return {
    ...brief,
    prepared: record.items.flatMap((i) => {
      const plan = all.find((p) => p.id === i.planId);
      return plan ? [{ ...i, status: plan.status }] : [];
    }),
  };
}
