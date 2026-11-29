import { z } from 'zod';
import {
  contract,
  DEFAULT_REVIEW_PREFERENCES,
  ReviewPreferencesSchema,
  type AppEvent,
  type Plan,
  type ReviewPreferences,
  type Output,
} from '@daybreak/contracts';
import {
  appError,
  toAppError,
  makeAnalyzeReview,
  makeDraftReviewReply,
  type AppRepo,
  type LanguageModelPort,
} from '@daybreak/core';
import { buildReplyPlan } from '@daybreak/agent';
import type { createReviewWorkRepo, createPlanRepo, SettingsRepo } from '@daybreak/db';

export const REVIEW_ANALYSIS_JOB = 'reviews.analyze';
export const AnalysisJobSchema = z.object({
  appId: z.string().uuid(),
  manual: z.boolean().default(false),
});
export const analysisKey = (appId: string) => `reviews.analyze:${appId}`;
type WorkRepo = ReturnType<typeof createReviewWorkRepo>;
export function makeReviewWorkflow(deps: {
  work: WorkRepo;
  plans: Pick<ReturnType<typeof createPlanRepo>, 'get' | 'create'>;
  apps: Pick<AppRepo, 'get' | 'list'>;
  settings: Pick<SettingsRepo, 'get' | 'set'>;
  model: LanguageModelPort;
  emit(e: AppEvent): void;
  queue(appId: string, manual: boolean): void;
}) {
  const preferences = (): ReviewPreferences =>
    deps.settings.get('reviews.preferences', ReviewPreferencesSchema) ?? DEFAULT_REVIEW_PREFERENCES;
  const analyze = makeAnalyzeReview({ model: deps.model, reviews: deps.work, preferences });
  const draft = makeDraftReviewReply({ model: deps.model, reviews: deps.work, preferences });
  const drafting = new Set<string>();
  let processing: Output<'reviews.processing'> = { running: false, processed: 0, error: null };
  const changed = (reviewId?: string) =>
    deps.emit({ type: 'reviews.changed', ...(reviewId ? { reviewId } : {}) });
  const detail = (reviewId: string) => {
    const value = deps.work.get(reviewId);
    if (!value) throw appError('NOT_FOUND', 'Review not found.');
    return value;
  };
  const prepare = (reviewId: string, expectedVersion: number): Plan => {
    const { review, work } = detail(reviewId);
    if (!work.draft || work.draft.version !== expectedVersion)
      throw appError('INVALID_INPUT', 'The draft changed. Reload before approving.');
    if (review.status === 'ignored' || review.status === 'replied')
      throw appError('FORBIDDEN', 'This review is skipped or already replied.');
    if (work.plan && ['draft', 'approved', 'running'].includes(work.plan.status)) {
      const plan = deps.plans.get(work.plan.id);
      if (plan) return plan;
    }
    return savePlan(review.appId, [reviewId]);
  };
  /** One reply plan for several drafted reviews of one app; each step is pinned to its draft. */
  const savePlan = (appId: string, reviewIds: string[]): Plan => {
    const app = deps.apps.get(appId);
    if (!app) throw appError('NOT_FOUND', 'App not found.');
    const items = reviewIds.map((id) => detail(id));
    const plan = buildReplyPlan({
      appId: app.id,
      appName: app.name,
      packageName: app.packageName,
      reviews: items.map((i) => i.review),
      replies: items.map((i) => ({ reviewId: i.review.id, body: i.work.draft?.body ?? '' })),
    });
    for (const step of plan.steps) {
      const input = z.record(z.string(), z.unknown()).parse(step.input);
      const item = items.find((i) => i.review.id === input.reviewId);
      step.input = {
        ...input,
        sourceKey: item?.work.sourceKey,
        draftVersion: item?.work.draft?.version,
      };
    }
    const saved = deps.plans.create(plan);
    for (const id of reviewIds) {
      deps.work.linkPlan(id, saved.id);
      changed(id);
    }
    deps.emit({ type: 'plans.changed', planId: saved.id });
    return saved;
  };
  /** Is a review free for a new reply plan (unanswered, not skipped, not already in one)? */
  const open = (reviewId: string) => {
    const { review, work } = detail(reviewId);
    return (
      review.status === 'new' &&
      !(work.plan && ['draft', 'approved', 'running'].includes(work.plan.status))
    );
  };
  return {
    preferences,
    /**
     * Draft any missing replies for these reviews, then bundle the ones that
     * are free into one draft plan. Nothing is posted: the plan waits for approval.
     */
    async prepareReplies(appId: string, reviewIds: string[]): Promise<Plan | null> {
      const ready: string[] = [];
      for (const id of reviewIds) {
        if (!open(id) || drafting.has(id)) continue;
        if (!detail(id).work.draft) {
          drafting.add(id);
          try {
            await draft(id);
          } finally {
            drafting.delete(id);
          }
        }
        if (detail(id).work.draft) ready.push(id);
      }
      return ready.length ? savePlan(appId, ready) : null;
    },
    async runAnalysis(raw: unknown) {
      const { appId, manual } = AnalysisJobSchema.parse(raw);
      if (!manual && !preferences().automatic) return;
      processing = { running: true, processed: 0, error: null };
      changed();
      try {
        for (const id of deps.work.pending(appId)) {
          if (!manual && !preferences().automatic) break;
          await analyze(id);
          processing.processed++;
          changed(id);
        }
      } catch (err) {
        // The IPC boundary converts the original failure; the UI sees only a safe message.
        processing.error = `Review analysis paused: ${toAppError(err).message}`;
        throw err;
      } finally {
        processing.running = false;
        changed();
      }
    },
    afterAnalysis(raw: unknown) {
      const { appId, manual } = AnalysisJobSchema.parse(raw);
      if ((manual || preferences().automatic) && deps.work.pending(appId, 1).length)
        deps.queue(appId, manual);
    },
    queueAfterSync(appId: string) {
      if (preferences().automatic && deps.work.pending(appId, 1).length) deps.queue(appId, false);
    },
    handlers: {
      'reviews.detail': (raw: unknown) =>
        detail(contract['reviews.detail'].input.parse(raw).reviewId),
      'reviews.preferences': () => preferences(),
      'reviews.setPreferences': (raw: unknown) => {
        const next = contract['reviews.setPreferences'].input.parse(raw);
        const before = preferences();
        deps.settings.set('reviews.preferences', next);
        if (next.language !== before.language) deps.work.invalidateAnalysis();
        if (next.automatic) for (const app of deps.apps.list()) deps.queue(app.id, false);
        changed();
        return next;
      },
      'reviews.analyze': (raw: unknown) => {
        const { appId } = contract['reviews.analyze'].input.parse(raw);
        const targets = appId ? [deps.apps.get(appId)].filter((a) => a !== null) : deps.apps.list();
        for (const app of targets) deps.queue(app.id, true);
        return { queued: targets.length };
      },
      'reviews.processing': () => processing,
      'reviews.draft': async (raw: unknown) => {
        const { reviewId } = contract['reviews.draft'].input.parse(raw);
        if (drafting.has(reviewId))
          throw appError('UNAVAILABLE', 'A draft is already being written for this review.');
        drafting.add(reviewId);
        try {
          const work = await draft(reviewId);
          changed(reviewId);
          return work;
        } finally {
          drafting.delete(reviewId);
        }
      },
      'reviews.saveDraft': (raw: unknown) => {
        const input = contract['reviews.saveDraft'].input.parse(raw);
        const work = deps.work.saveDraft({ ...input, model: null });
        changed(input.reviewId);
        return work;
      },
      'reviews.prepareReply': (raw: unknown) => {
        const q = contract['reviews.prepareReply'].input.parse(raw);
        return prepare(q.reviewId, q.expectedVersion);
      },
      'reviews.ignore': (raw: unknown) => {
        const q = contract['reviews.ignore'].input.parse(raw);
        deps.work.ignore(q.reviewId, q.ignored);
        changed(q.reviewId);
        return { ok: true as const };
      },
    },
  };
}
