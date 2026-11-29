import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import { ReviewAnalysisSchema, type ReviewAnalysis, type ReviewWork } from '@daybreak/contracts';
import { appError, replyLimit, reviewSourceKey, type ReviewWorkPort } from '@daybreak/core';
import type { DB } from '../open';
import { plans, reviewReplies, reviews, reviewWork } from '../schema';
import { toReview } from './reviews';

export const activeReplyPlan = (work: ReviewWork) =>
  work.plan && ['draft', 'approved', 'running'].includes(work.plan.status);

export function createReviewWorkRepo(db: DB) {
  const get: ReviewWorkPort['get'] = (reviewId) => {
    const row = db.select().from(reviews).where(eq(reviews.id, reviewId)).get();
    if (!row) return null;
    const review = toReview(row);
    const sourceKey = reviewSourceKey(review);
    const stored = db.select().from(reviewWork).where(eq(reviewWork.reviewId, reviewId)).get();
    const valid = stored?.sourceKey === sourceKey ? stored : null;
    const plan = valid?.planId
      ? (db
          .select({ id: plans.id, status: plans.status })
          .from(plans)
          .where(eq(plans.id, valid.planId))
          .get() ?? null)
      : null;
    const parsed = ReviewAnalysisSchema.safeParse(valid?.analysisJson);
    return {
      review,
      work: {
        sourceKey,
        analysis: parsed.success ? parsed.data : null,
        draft: valid?.draftBody
          ? { body: valid.draftBody, version: valid.draftVersion, model: valid.draftModel }
          : null,
        plan,
      },
    };
  };
  const require = (reviewId: string, sourceKey?: string) => {
    const value = get(reviewId);
    if (!value) throw appError('NOT_FOUND', 'Review not found.');
    if (sourceKey !== undefined && value.work.sourceKey !== sourceKey)
      throw appError(
        'INVALID_INPUT',
        'The review changed. Reload it before saving or posting a reply.',
      );
    return value;
  };
  return {
    get,
    saveAnalysis(reviewId: string, sourceKey: string, analysis: ReviewAnalysis) {
      db.transaction((tx) => {
        require(reviewId, sourceKey);
        const existing = tx
          .select()
          .from(reviewWork)
          .where(eq(reviewWork.reviewId, reviewId))
          .get();
        tx.insert(reviewWork)
          .values({ reviewId, sourceKey, analysisJson: analysis })
          .onConflictDoUpdate({
            target: reviewWork.reviewId,
            set: {
              sourceKey,
              analysisJson: analysis,
              ...(existing?.sourceKey !== sourceKey
                ? { draftBody: null, draftVersion: 0, draftModel: null, planId: null }
                : {}),
            },
          })
          .run();
        tx.update(reviews)
          .set({ cluster: analysis.category, sentiment: analysis.sentiment })
          .where(eq(reviews.id, reviewId))
          .run();
      });
    },
    saveDraft(input: {
      reviewId: string;
      sourceKey: string;
      expectedVersion: number;
      body: string;
      model: string | null;
    }): ReviewWork {
      return db.transaction((tx) => {
        const { review, work } = require(input.reviewId, input.sourceKey);
        if (review.status === 'replied' || review.status === 'ignored' || activeReplyPlan(work))
          throw appError(
            'FORBIDDEN',
            'This review already has a reply, is skipped, or has an active plan awaiting a decision.',
          );
        if ((work.draft?.version ?? 0) !== input.expectedVersion)
          throw appError(
            'INVALID_INPUT',
            'The draft changed in another view. Reload before saving.',
          );
        const body = input.body.trim();
        if (!body || body.length > replyLimit(review))
          throw appError(
            'INVALID_INPUT',
            `Keep the reply between 1 and ${replyLimit(review)} characters.`,
          );
        tx.insert(reviewWork)
          .values({
            reviewId: review.id,
            sourceKey: work.sourceKey,
            draftBody: body,
            draftVersion: input.expectedVersion + 1,
            draftModel: input.model,
          })
          .onConflictDoUpdate({
            target: reviewWork.reviewId,
            set: {
              sourceKey: work.sourceKey,
              draftBody: body,
              draftVersion: input.expectedVersion + 1,
              draftModel: input.model,
              planId: null,
              analysisJson: work.analysis,
            },
          })
          .run();
        tx.update(reviews).set({ status: 'drafted' }).where(eq(reviews.id, review.id)).run();
        return require(review.id).work;
      });
    },
    toneExamples(appId: string): string[] {
      return db
        .select({ body: reviewReplies.finalBody })
        .from(reviewReplies)
        .innerJoin(reviews, eq(reviews.id, reviewReplies.reviewId))
        .where(
          and(
            eq(reviews.appId, appId),
            isNotNull(reviewReplies.postedAt),
            eq(reviewReplies.approvedBy, 'user'),
          ),
        )
        .orderBy(desc(reviewReplies.postedAt))
        .limit(5)
        .all()
        .flatMap((r) => (r.body ? [r.body] : []));
    },
    invalidateAnalysis() {
      db.transaction((tx) => {
        tx.update(reviewWork).set({ analysisJson: null }).run();
        tx.update(reviews).set({ cluster: null, sentiment: null }).run();
      });
    },
    pending(appId?: string, limit = 20) {
      return db
        .select({ id: reviews.id })
        .from(reviews)
        .leftJoin(reviewWork, eq(reviews.id, reviewWork.reviewId))
        .where(and(appId ? eq(reviews.appId, appId) : undefined, isNull(reviews.cluster)))
        .orderBy(desc(reviews.createdAt))
        .limit(limit)
        .all()
        .map((r) => r.id);
    },
    linkPlan(reviewId: string, planId: string) {
      db.update(reviewWork).set({ planId }).where(eq(reviewWork.reviewId, reviewId)).run();
    },
    ignore(reviewId: string, ignored: boolean) {
      const { review, work } = require(reviewId);
      if (review.status === 'replied' || activeReplyPlan(work))
        throw appError(
          'FORBIDDEN',
          'A replied review or a review with an active plan cannot be skipped.',
        );
      db.update(reviews)
        .set({ status: ignored ? 'ignored' : work.draft ? 'drafted' : 'new' })
        .where(eq(reviews.id, reviewId))
        .run();
    },
    validateReply(reviewId: string, sourceKey?: string, version?: number, planId?: string) {
      const value = require(reviewId, sourceKey);
      if (value.review.status === 'ignored')
        throw appError('FORBIDDEN', 'This review was skipped.');
      if (
        version !== undefined &&
        (value.work.draft?.version !== version || value.work.plan?.id !== planId)
      )
        throw appError(
          'FORBIDDEN',
          'This reply plan was superseded by a newer draft. Review the current draft.',
        );
      return value;
    },
  };
}
