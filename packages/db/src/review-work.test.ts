import { expect, it } from 'vitest';
import { openDatabase } from './open';
import { createAppRepo } from './repos/apps';
import { createReviewAdmin, createReviewRepo } from './repos/reviews';
import { createReviewWorkRepo } from './repos/review-work';
import { createPlanRepo } from './repos/plans';
import type { StoreReview } from '@daybreak/core';
import type { Plan } from '@daybreak/contracts';

async function setup() {
  const opened = await openDatabase(':memory:');
  const apps = createAppRepo(opened.db);
  const app = apps.create({
    name: 'Test',
    packageName: 'com.test.app',
    bundleId: null,
    ascAppId: null,
    ascCredentialId: null,
    playCredentialId: null,
    repoPath: null,
  });
  const reviews = createReviewRepo(opened.db);
  const source: StoreReview = {
    storeReviewId: 'r1',
    rating: 2,
    title: 'Crash',
    body: 'Crashes on opening',
    locale: 'en',
    territory: null,
    appVersion: null,
    author: null,
    createdAt: 1,
    updatedAt: 1,
    replied: false,
    raw: { test: true },
  };
  reviews.upsert(app.id, 'google_play', source);
  const review = reviews.list({ cursor: null, limit: 1 }).items[0];
  if (!review) throw new Error('No review');
  return {
    ...opened,
    app,
    review,
    source,
    reviews,
    work: createReviewWorkRepo(opened.db),
    plans: createPlanRepo(opened.db),
  };
}
it('saves versioned drafts, filters analysis and restores skipped reviews', async () => {
  const s = await setup();
  const current = s.work.get(s.review.id);
  if (!current) throw new Error('No work');
  const input = {
    reviewId: s.review.id,
    sourceKey: current.work.sourceKey,
    expectedVersion: 0,
    body: 'Sorry about that.',
    model: 'codex',
  };
  s.work.saveAnalysis(s.review.id, input.sourceKey, {
    category: 'bug',
    sentiment: 'negative',
    language: 'English',
    translatedBody: null,
    translatedTitle: null,
  });
  expect(s.reviews.list({ cursor: null, limit: 50, category: 'bug' }).items).toHaveLength(1);
  expect(s.work.saveDraft(input).draft?.version).toBe(1);
  expect(() => s.work.saveDraft(input)).toThrow('draft changed');
  expect(s.work.get(s.review.id)?.review.status).toBe('drafted');
  s.work.ignore(s.review.id, true);
  expect(s.work.get(s.review.id)?.review.status).toBe('ignored');
  s.work.ignore(s.review.id, false);
  expect(s.work.get(s.review.id)?.review.status).toBe('drafted');
  s.close();
});
it('invalidates analysis and drafts when the reviewer edits their review', async () => {
  const s = await setup();
  const old = s.work.get(s.review.id);
  if (!old) throw new Error('No review');
  s.work.saveDraft({
    reviewId: s.review.id,
    sourceKey: old.work.sourceKey,
    expectedVersion: 0,
    body: 'Sorry!',
    model: null,
  });
  s.reviews.upsert(s.app.id, 'google_play', {
    ...s.source,
    updatedAt: 2,
    body: 'Actually it is fixed',
  });
  expect(s.work.get(s.review.id)?.work.draft).toBeNull();
  expect(s.work.get(s.review.id)?.review.status).toBe('new');
  expect(() => s.work.validateReply(s.review.id, old.work.sourceKey)).toThrow('review changed');
  s.close();
});
it('locks drafts behind active plans and rejects superseded plan retries', async () => {
  const s = await setup();
  const old = s.work.get(s.review.id);
  if (!old) throw new Error('No review');
  const input = {
    reviewId: s.review.id,
    sourceKey: old.work.sourceKey,
    expectedVersion: 0,
    body: 'Thanks!',
    model: null,
  };
  s.work.saveDraft(input);
  const plan: Plan = {
    id: '33333333-3333-4333-8333-333333333333',
    appId: s.app.id,
    kind: 'replies',
    title: 'Reply',
    goal: '',
    status: 'draft',
    steps: [],
    confirmedDestructive: [],
    createdAt: 1,
    approvedAt: null,
  };
  s.plans.create(plan);
  s.work.linkPlan(s.review.id, plan.id);
  expect(() => s.work.saveDraft({ ...input, expectedVersion: 1 })).toThrow('active plan');
  expect(() => s.work.ignore(s.review.id, true)).toThrow();
  s.plans.setStatus(plan.id, 'failed');
  s.work.saveDraft({ ...input, expectedVersion: 1, body: 'Updated draft' });
  expect(() => s.work.validateReply(s.review.id, old.work.sourceKey, 1, plan.id)).toThrow(
    'superseded',
  );
  s.close();
});
it('uses only posted, user-approved same-app replies as tone examples', async () => {
  const s = await setup();
  expect(s.work.toneExamples(s.app.id)).toEqual([]);
  createReviewAdmin(s.db).recordReply(s.review.id, 'Thank you for the detailed report.', 'codex');
  expect(s.work.toneExamples(s.app.id)).toEqual(['Thank you for the detailed report.']);
  expect(s.work.toneExamples('other-app')).toEqual([]);
  s.close();
});
