import type { Plan, Review, ReviewReplies } from '@daybreak/contracts';
import { appError, reviewSourceKey } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';

export const REPLY_STEP = 'store.review.reply';
const LIMIT = { app_store: 5970, google_play: 350 } as const;

const excerpt = (r: Review) => {
  const t = (r.title ? `${r.title} — ${r.body}` : r.body).replace(/\s+/g, ' ').trim();
  return t.length > 90 ? `${t.slice(0, 89)}…` : t;
};

/**
 * One step per reply. Reviews that already have a reply are kept as
 * "already in place" (Daybreak never overwrites a reply). Store limits are
 * enforced here, before anything is sent.
 */
export function buildReplyPlan(input: {
  appId: string;
  appName: string;
  packageName: string | null;
  reviews: Review[];
  replies: ReviewReplies;
  goal?: string;
}): Plan {
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'replies',
    title: `Reply to ${input.replies.length} review${input.replies.length === 1 ? '' : 's'} of ${input.appName}`,
    goal: input.goal ?? 'Reply to reviews',
  });
  for (const { reviewId, body } of input.replies) {
    const r = input.reviews.find((x) => x.id === reviewId);
    if (!r)
      throw appError('NOT_FOUND', `No review with id ${reviewId}. Use ids from search_reviews.`);
    if (r.appId !== input.appId)
      throw appError('INVALID_INPUT', 'Every reply in one plan must be for the same app.');
    if (body.length > LIMIT[r.store]) {
      throw appError(
        'INVALID_INPUT',
        `Replies on ${r.store === 'app_store' ? 'the App Store' : 'Google Play'} are limited to ${LIMIT[r.store]} characters (this one is ${body.length}).`,
      );
    }
    if (r.store === 'google_play' && !input.packageName)
      throw appError('INVALID_INPUT', 'This app has no Google Play package name.');
    const done = r.status === 'replied';
    plan.add({
      kind: REPLY_STEP,
      input: {
        reviewId: r.id,
        sourceKey: reviewSourceKey(r),
        store: r.store,
        storeReviewId: r.storeReviewId,
        packageName: input.packageName,
        body,
        rating: r.rating,
        review: excerpt(r),
      },
      change: done ? 'unchanged' : 'create',
      group: `${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}  ${excerpt(r)}`,
      title: done
        ? 'Already replied'
        : `Reply on ${r.store === 'app_store' ? 'the App Store' : 'Google Play'}`,
      detail: done ? 'Daybreak never overwrites an existing reply.' : body,
    });
  }
  return plan.finalize();
}
