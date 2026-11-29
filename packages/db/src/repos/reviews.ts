import { randomUUID } from 'node:crypto';
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  lt,
  lte,
  max,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from 'drizzle-orm';
import { ReviewCategorySchema, type Review } from '@daybreak/contracts';
import type { ReviewRepo, UpsertResult } from '@daybreak/core';
import type { DB } from '../open';
import { reviewReplies, reviews } from '../schema';

export const toReview = (r: typeof reviews.$inferSelect): Review => ({
  id: r.id,
  appId: r.appId,
  store: r.store,
  storeReviewId: r.storeReviewId,
  rating: r.rating,
  title: r.title,
  body: r.body,
  locale: r.locale,
  territory: r.territory,
  appVersion: r.appVersion,
  author: r.author,
  createdAt: r.createdAt,
  status: r.status,
  updatedAt: r.updatedAt,
  category: ReviewCategorySchema.safeParse(r.cluster).data ?? null,
});

/** Keyset cursor: `<createdAt>:<id>`, newest first. */
const encode = (r: Review) => `${r.createdAt}:${r.id}`;
function decode(cursor: string): { at: number; id: string } | null {
  const i = cursor.indexOf(':');
  const at = Number(cursor.slice(0, i));
  return i > 0 && Number.isFinite(at) ? { at, id: cursor.slice(i + 1) } : null;
}

/**
 * Case-insensitive "contains". Wildcards in the search are escaped (and SQLite
 * needs the explicit ESCAPE clause), so "50%" means the text "50%".
 */
const contains = (col: AnyColumn, q: string) =>
  sql`${col} like ${`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`} escape '\\'`;

export function createReviewRepo(db: DB): ReviewRepo {
  return {
    latestTimestamp: (appId, store) =>
      db
        .select({ at: max(reviews.createdAt) })
        .from(reviews)
        .where(and(eq(reviews.appId, appId), eq(reviews.store, store)))
        .get()?.at ?? undefined,

    upsert: (appId, store, r): UpsertResult =>
      db.transaction((tx) => {
        const existing = tx
          .select()
          .from(reviews)
          .where(and(eq(reviews.store, store), eq(reviews.storeReviewId, r.storeReviewId)))
          .get();
        if (!existing) {
          tx.insert(reviews)
            .values({
              id: randomUUID(),
              appId,
              store,
              storeReviewId: r.storeReviewId,
              rating: r.rating,
              title: r.title,
              body: r.body,
              locale: r.locale,
              territory: r.territory,
              appVersion: r.appVersion,
              author: r.author,
              createdAt: r.createdAt,
              updatedAt: r.updatedAt,
              status: r.replied ? 'replied' : 'new',
              rawJson: r.raw,
            })
            .run();
          return 'added';
        }
        const edited = r.updatedAt > existing.updatedAt;
        // A reply made on the store's site moves new/drafted to replied; an
        // "ignored" decision by the user is kept.
        const nowReplied =
          r.replied && (existing.status === 'new' || existing.status === 'drafted');
        if (!edited && !nowReplied) return 'unchanged';
        tx.update(reviews)
          .set({
            ...(edited
              ? {
                  rating: r.rating,
                  title: r.title,
                  body: r.body,
                  updatedAt: r.updatedAt,
                  rawJson: r.raw,
                  cluster: null,
                  sentiment: null,
                  ...(existing.status === 'drafted' ? { status: 'new' as const } : {}),
                }
              : {}),
            ...(nowReplied ? { status: 'replied' as const } : {}),
            syncedAt: Date.now(),
          })
          .where(eq(reviews.id, existing.id))
          .run();
        return 'updated';
      }),

    list: ({ appId, status, category, store, minRating, maxRating, search, cursor, limit }) => {
      const c = cursor ? decode(cursor) : null;
      const q = search?.trim();
      const conds: (SQL | undefined)[] = [
        appId ? eq(reviews.appId, appId) : undefined,
        status ? eq(reviews.status, status) : undefined,
        category ? eq(reviews.cluster, category) : undefined,
        store ? eq(reviews.store, store) : undefined,
        minRating ? gte(reviews.rating, minRating) : undefined,
        maxRating ? lte(reviews.rating, maxRating) : undefined,
        q
          ? or(contains(reviews.title, q), contains(reviews.body, q), contains(reviews.author, q))
          : undefined,
        c
          ? or(lt(reviews.createdAt, c.at), and(eq(reviews.createdAt, c.at), lt(reviews.id, c.id)))
          : undefined,
      ];
      const rows = db
        .select()
        .from(reviews)
        .where(and(...conds))
        .orderBy(desc(reviews.createdAt), desc(reviews.id))
        .limit(limit + 1)
        .all()
        .map(toReview);
      const items = rows.slice(0, limit);
      const last = items.at(-1);
      return { items, nextCursor: rows.length > limit && last ? encode(last) : null };
    },
  };
}

/** Extra review operations used by the worker (not part of the core port). */
export function createReviewAdmin(db: DB) {
  return {
    byIds(ids: string[]): Review[] {
      if (ids.length === 0) return [];
      return db.select().from(reviews).where(inArray(reviews.id, ids)).all().map(toReview);
    },
    /** A reply was posted: mark the review and keep the text (tone examples later). */
    recordReply(reviewId: string, body: string, model: string | null, now = Date.now()) {
      db.transaction((tx) => {
        tx.update(reviews).set({ status: 'replied' }).where(eq(reviews.id, reviewId)).run();
        tx.insert(reviewReplies)
          .values({
            id: randomUUID(),
            reviewId,
            draftBody: body,
            finalBody: body,
            postedAt: now,
            model,
            approvedBy: 'user',
          })
          .run();
      });
    },
  };
}
