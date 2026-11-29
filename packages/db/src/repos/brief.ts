import { and, avg, count, desc, eq, gte, lt, sql } from 'drizzle-orm';
import type { Review } from '@daybreak/contracts';
import type { DB } from '../open';
import { apps, reviews } from '../schema';
import { toReview } from './reviews';

const DAY = 24 * 60 * 60_000;

export interface ReviewBrief {
  totalReviews: number;
  newLast24h: number;
  newPrev24h: number;
  avgRating30d: number | null;
  avgRatingPrev30d: number | null;
  /** 14 local-midnight buckets, oldest first. */
  dailyCounts: number[];
  dailyAvgRating: (number | null)[];
  latest: Review[];
  /** Apps with reviews still waiting for a reply, lowest ratings first. */
  waiting: { appId: string; appName: string; count: number; lowRated: number }[];
}

/** Everything the Today page needs about reviews, in one place. */
export function reviewBrief(
  db: DB,
  now = Date.now(),
  startOfToday = localMidnight(now),
): ReviewBrief {
  const n = (r: { n: number | null } | undefined) => Number(r?.n ?? 0);
  const countSince = (from: number, to: number) =>
    n(
      db
        .select({ n: count() })
        .from(reviews)
        .where(and(gte(reviews.createdAt, from), lt(reviews.createdAt, to)))
        .get(),
    );
  const avgBetween = (from: number, to: number) => {
    const v = db
      .select({ a: avg(reviews.rating) })
      .from(reviews)
      .where(and(gte(reviews.createdAt, from), lt(reviews.createdAt, to)))
      .get()?.a;
    return v == null ? null : Math.round(Number(v) * 100) / 100;
  };

  const first = startOfToday - 13 * DAY;
  const buckets = db
    .select({
      day: sql<number>`cast((${reviews.createdAt} - ${first}) / ${DAY} as integer)`,
      n: count(),
      a: avg(reviews.rating),
    })
    .from(reviews)
    .where(gte(reviews.createdAt, first))
    .groupBy(sql`1`)
    .all();
  const dailyCounts = Array.from({ length: 14 }, () => 0);
  const dailyAvgRating: (number | null)[] = Array.from({ length: 14 }, () => null);
  for (const b of buckets) {
    if (b.day >= 0 && b.day < 14) {
      dailyCounts[b.day] = Number(b.n);
      dailyAvgRating[b.day] = b.a == null ? null : Number(b.a);
    }
  }

  const waiting = db
    .select({
      appId: reviews.appId,
      appName: apps.name,
      count: count(),
      lowRated: sql<number>`sum(case when ${reviews.rating} <= 2 then 1 else 0 end)`,
    })
    .from(reviews)
    .innerJoin(apps, eq(apps.id, reviews.appId))
    .where(eq(reviews.status, 'new'))
    .groupBy(reviews.appId)
    .orderBy(desc(sql`4`), desc(sql`3`))
    .all()
    .map((w) => ({ ...w, count: Number(w.count), lowRated: Number(w.lowRated ?? 0) }));

  return {
    totalReviews: n(db.select({ n: count() }).from(reviews).get()),
    newLast24h: countSince(now - DAY, now + 1),
    newPrev24h: countSince(now - 2 * DAY, now - DAY),
    avgRating30d: avgBetween(now - 30 * DAY, now + 1),
    avgRatingPrev30d: avgBetween(now - 60 * DAY, now - 30 * DAY),
    dailyCounts,
    dailyAvgRating,
    latest: db.select().from(reviews).orderBy(desc(reviews.createdAt)).limit(4).all().map(toReview),
    waiting,
  };
}

/** Rating count, average and a 1–5 star histogram for one app. */
export function reviewStats(db: DB, appId: string) {
  const rows = db
    .select({ rating: reviews.rating, n: count() })
    .from(reviews)
    .where(eq(reviews.appId, appId))
    .groupBy(reviews.rating)
    .all();
  const histogram = [0, 0, 0, 0, 0];
  let total = 0;
  let sum = 0;
  for (const r of rows) {
    const n = Number(r.n);
    if (r.rating >= 1 && r.rating <= 5) histogram[r.rating - 1] = n;
    total += n;
    sum += r.rating * n;
  }
  return { count: total, average: total ? Math.round((sum / total) * 10) / 10 : null, histogram };
}

function localMidnight(t: number) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
