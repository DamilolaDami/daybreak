import { describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import {
  contract,
  DEFAULT_REVIEW_PREFERENCES,
  type App,
  type Plan,
  type ReviewWork,
  type Review,
} from '@daybreak/contracts';
import { reviewSourceKey, type LanguageModelPort } from '@daybreak/core';
import { makeReviewWorkflow } from './review-workflow';

function setup() {
  const app: App = {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Test',
    packageName: 'com.test.app',
    bundleId: null,
    ascAppId: null,
    ascCredentialId: null,
    playCredentialId: null,
    repoPath: null,
    createdAt: 1,
  };
  const review: Review = {
    id: '11111111-1111-4111-8111-111111111111',
    appId: app.id,
    store: 'google_play',
    storeReviewId: 'r1',
    rating: 2,
    title: null,
    body: 'Crashes',
    locale: 'en',
    territory: null,
    appVersion: null,
    author: null,
    createdAt: 1,
    status: 'new',
  };
  const current: { review: Review; work: ReviewWork } = {
    review,
    work: {
      sourceKey: reviewSourceKey(review),
      analysis: null,
      draft: { body: 'Sorry about that.', version: 1, model: 'codex' },
      plan: null,
    },
  };
  const saved = new Map<string, Plan>();
  const values = new Map<string, unknown>();
  const work = {
    get: vi.fn(() => current),
    saveAnalysis: vi.fn(),
    saveDraft: vi.fn(() => current.work),
    toneExamples: () => [],
    pending: vi.fn(() => [review.id]),
    invalidateAnalysis: vi.fn(),
    linkPlan: (_reviewId: string, planId: string) => {
      current.work.plan = { id: planId, status: 'draft' };
    },
    ignore: vi.fn(),
    validateReply: () => current,
  };
  const plans = {
    get: (id: string) => saved.get(id) ?? null,
    create: vi.fn((p: Plan) => {
      saved.set(p.id, p);
      return p;
    }),
  };
  const model: LanguageModelPort = {
    generate: vi.fn<LanguageModelPort['generate']>(async () => ({
      text: JSON.stringify({
        category: 'bug',
        sentiment: 'negative',
        language: 'English',
        translatedTitle: null,
        translatedBody: null,
      }),
      usage: { inputTokens: 1, outputTokens: 1 },
      billing: 'subscription',
    })),
  };
  const queue = vi.fn();
  const emit = vi.fn();
  const workflow = makeReviewWorkflow({
    work,
    plans,
    apps: { get: () => app, list: () => [app] },
    settings: {
      get<T>(key: string, schema: z.ZodType<T>): T | null {
        const v = values.get(key);
        return v === undefined ? null : schema.parse(v);
      },
      set: (key, value) => {
        values.set(key, value);
      },
    },
    model,
    queue,
    emit,
  });
  return { workflow, work, plans, current, model, queue, emit, app, review };
}
describe('review workflow worker handlers', () => {
  it('prepares a draft plan, reuses it, and never performs approval or posting', () => {
    const s = setup();
    const input = { reviewId: s.review.id, expectedVersion: 1 };
    const plan = contract['reviews.prepareReply'].output.parse(
      s.workflow.handlers['reviews.prepareReply'](input),
    );
    expect(plan.status).toBe('draft');
    expect(plan.steps[0]?.input).toMatchObject({
      body: 'Sorry about that.',
      draftVersion: 1,
      sourceKey: s.current.work.sourceKey,
    });
    expect(s.workflow.handlers['reviews.prepareReply'](input)).toEqual(plan);
    expect(s.plans.create).toHaveBeenCalledTimes(1);
    expect(() =>
      s.workflow.handlers['reviews.prepareReply']({ ...input, expectedVersion: 2 }),
    ).toThrow('draft changed');
  });
  it('bundles drafted reviews into one pinned draft plan and skips reviews already in one', async () => {
    const s = setup();
    const plan = await s.workflow.prepareReplies(s.app.id, [s.review.id]);
    expect(plan?.status).toBe('draft');
    expect(plan?.steps[0]?.input).toMatchObject({
      reviewId: s.review.id,
      body: 'Sorry about that.',
      draftVersion: 1,
      sourceKey: s.current.work.sourceKey,
    });
    // Linked to a draft plan now, so a second pass makes nothing new.
    expect(await s.workflow.prepareReplies(s.app.id, [s.review.id])).toBeNull();
    expect(s.plans.create).toHaveBeenCalledTimes(1);
    expect(s.model.generate).not.toHaveBeenCalled();
  });
  it('automatically analyzes after sync only when enabled and emits refreshed data', async () => {
    const s = setup();
    s.workflow.queueAfterSync(s.app.id);
    expect(s.queue).toHaveBeenCalledWith(s.app.id, false);
    await s.workflow.runAnalysis({ appId: s.app.id });
    expect(s.work.saveAnalysis).toHaveBeenCalled();
    expect(s.workflow.handlers['reviews.processing']()).toEqual({
      running: false,
      processed: 1,
      error: null,
    });
    s.workflow.handlers['reviews.setPreferences']({
      ...DEFAULT_REVIEW_PREFERENCES,
      automatic: false,
      language: 'French',
    });
    expect(s.work.invalidateAnalysis).toHaveBeenCalled();
    s.queue.mockClear();
    s.workflow.queueAfterSync(s.app.id);
    expect(s.queue).not.toHaveBeenCalled();
  });
  it('returns skipped-review actions as local mutations', () => {
    const s = setup();
    expect(s.workflow.handlers['reviews.ignore']({ reviewId: s.review.id, ignored: true })).toEqual(
      { ok: true },
    );
    expect(s.work.ignore).toHaveBeenCalledWith(s.review.id, true);
    expect(s.emit).toHaveBeenCalledWith({ type: 'reviews.changed', reviewId: s.review.id });
  });
});
