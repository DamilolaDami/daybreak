import type { Review, ReviewAnalysis, ReviewWork } from '@daybreak/contracts';

/** A result belongs to this exact review text, not just its store id. */
export const reviewSourceKey = (r: Review) =>
  JSON.stringify([r.id, r.updatedAt ?? r.createdAt, r.rating, r.title, r.body]);
export interface ReviewWorkPort {
  get(reviewId: string): { review: Review; work: ReviewWork } | null;
  saveAnalysis(reviewId: string, sourceKey: string, analysis: ReviewAnalysis): void;
  saveDraft(input: {
    reviewId: string;
    sourceKey: string;
    expectedVersion: number;
    body: string;
    model: string | null;
  }): ReviewWork;
  toneExamples(appId: string): string[];
}
export const replyLimit = (review: Review) => (review.store === 'google_play' ? 350 : 5970);
