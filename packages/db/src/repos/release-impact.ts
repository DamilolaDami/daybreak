import { and, asc, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { ReleaseCandidateSchema, ReleaseReviewWindowSchema, type Store } from '@daybreak/contracts';
import type { DB } from '../open';
import { reviews } from '../schema';
import { toReview } from './reviews';

/** All synced review counts in a period; only five low-rated examples leave the DB. */
export function createReleaseImpactRepo(db: DB) {
  return {
    /** Versions by the first synced review that mentions them, newest first. */
    versionsSeen(appId: string, store: Store, limit = 8) {
      return db
        .select({
          version: reviews.appVersion,
          first: sql<number>`min(${reviews.createdAt})`,
          reviews: sql<number>`count(*)`,
        })
        .from(reviews)
        .where(
          and(
            eq(reviews.appId, appId),
            eq(reviews.store, store),
            sql`${reviews.appVersion} is not null and ${reviews.appVersion} != ''`,
          ),
        )
        .groupBy(reviews.appVersion)
        .orderBy(desc(sql`min(${reviews.createdAt})`))
        .limit(limit)
        .all()
        .map((row) =>
          ReleaseCandidateSchema.parse({
            version: row.version,
            firstSeen: new Date(row.first).toISOString().slice(0, 10),
            source: 'reviews',
            count: row.reviews,
          }),
        );
    },
    reviewWindow(appId: string, store: Store, from: number, until: number) {
      const filter = and(
        eq(reviews.appId, appId),
        eq(reviews.store, store),
        gte(reviews.createdAt, from),
        lt(reviews.createdAt, until),
      );
      const totals = db
        .select({
          count: sql<number>`count(*)`,
          lowRated: sql<number>`coalesce(sum(case when ${reviews.rating} <= 2 then 1 else 0 end), 0)`,
          ratingTotal: sql<number>`coalesce(sum(${reviews.rating}), 0)`,
        })
        .from(reviews)
        .where(filter)
        .get();
      const samples = db
        .select()
        .from(reviews)
        .where(and(filter, sql`${reviews.rating} <= 2`))
        .orderBy(asc(reviews.rating), desc(reviews.createdAt))
        .limit(5)
        .all()
        .map(toReview);
      return ReleaseReviewWindowSchema.parse({ ...totals, samples });
    },
  };
}
