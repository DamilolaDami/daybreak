import { and, asc, desc, eq, gte, lte, sql } from 'drizzle-orm';
import type { DB } from '../open';
import { keywordRanks, storeFunnelDays, storeTerritoryDays } from '../schema';

export interface FunnelDayRow {
  appId: string;
  date: string;
  source: string;
  impressions: number;
  pageViews: number;
  gets: number;
}

export interface TerritoryTotal {
  territory: string;
  impressions: number;
  pageViews: number;
  gets: number;
}

export interface KeywordRankRow {
  keyword: string;
  country: string;
  date: string;
  rank: number | null;
  /** Unvalidated JSON; callers parse it. */
  raw: unknown;
}

/** App Store funnel and keyword ranks. The worker is the only writer. */
export function createAsoRepo(db: DB) {
  return {
    /** Replace one day's rows for an app (a report day is always complete or re-sent whole). */
    putFunnelDay(
      appId: string,
      date: string,
      rows: (Omit<FunnelDayRow, 'appId' | 'date'> & { raw: unknown })[],
    ) {
      db.transaction((tx) => {
        tx.delete(storeFunnelDays)
          .where(and(eq(storeFunnelDays.appId, appId), eq(storeFunnelDays.date, date)))
          .run();
        for (const r of rows)
          tx.insert(storeFunnelDays)
            .values({
              appId,
              date,
              source: r.source,
              impressions: r.impressions,
              pageViews: r.pageViews,
              gets: r.gets,
              rawJson: r.raw,
            })
            .run();
      });
    },
    funnel(appId: string, from: string, to: string): FunnelDayRow[] {
      return db
        .select({
          appId: storeFunnelDays.appId,
          date: storeFunnelDays.date,
          source: storeFunnelDays.source,
          impressions: storeFunnelDays.impressions,
          pageViews: storeFunnelDays.pageViews,
          gets: storeFunnelDays.gets,
        })
        .from(storeFunnelDays)
        .where(
          and(
            eq(storeFunnelDays.appId, appId),
            gte(storeFunnelDays.date, from),
            lte(storeFunnelDays.date, to),
          ),
        )
        .orderBy(asc(storeFunnelDays.date))
        .all();
    },
    /** Replace one day's territory rows for an app. */
    putTerritoryDay(appId: string, date: string, rows: (TerritoryTotal & { raw: unknown })[]) {
      db.transaction((tx) => {
        tx.delete(storeTerritoryDays)
          .where(and(eq(storeTerritoryDays.appId, appId), eq(storeTerritoryDays.date, date)))
          .run();
        for (const r of rows)
          tx.insert(storeTerritoryDays)
            .values({
              appId,
              date,
              territory: r.territory,
              impressions: r.impressions,
              pageViews: r.pageViews,
              gets: r.gets,
              rawJson: r.raw,
            })
            .run();
      });
    },
    /** Each territory's counts summed over [from, to], biggest first. */
    territories(appId: string, from: string, to: string): TerritoryTotal[] {
      return db
        .select({
          territory: storeTerritoryDays.territory,
          impressions: sql<number>`sum(${storeTerritoryDays.impressions})`,
          pageViews: sql<number>`sum(${storeTerritoryDays.pageViews})`,
          gets: sql<number>`sum(${storeTerritoryDays.gets})`,
        })
        .from(storeTerritoryDays)
        .where(
          and(
            eq(storeTerritoryDays.appId, appId),
            gte(storeTerritoryDays.date, from),
            lte(storeTerritoryDays.date, to),
          ),
        )
        .groupBy(storeTerritoryDays.territory)
        .orderBy(desc(sql`sum(${storeTerritoryDays.impressions})`))
        .all();
    },
    /** The newest report day stored for an app, if any. */
    latestFunnelDate(appId: string): string | null {
      return (
        db
          .select({ date: storeFunnelDays.date })
          .from(storeFunnelDays)
          .where(eq(storeFunnelDays.appId, appId))
          .orderBy(desc(storeFunnelDays.date))
          .limit(1)
          .get()?.date ?? null
      );
    },
    putRank(row: {
      appId: string;
      keyword: string;
      country: string;
      date: string;
      rank: number | null;
      raw: unknown;
    }) {
      db.insert(keywordRanks)
        .values({
          appId: row.appId,
          keyword: row.keyword,
          country: row.country,
          date: row.date,
          rank: row.rank,
          rawJson: row.raw,
        })
        .onConflictDoUpdate({
          target: [
            keywordRanks.appId,
            keywordRanks.keyword,
            keywordRanks.country,
            keywordRanks.date,
          ],
          set: { rank: row.rank, rawJson: row.raw, fetchedAt: Date.now() },
        })
        .run();
    },
    ranks(appId: string, since: string): KeywordRankRow[] {
      return db
        .select({
          keyword: keywordRanks.keyword,
          country: keywordRanks.country,
          date: keywordRanks.date,
          rank: keywordRanks.rank,
          raw: keywordRanks.rawJson,
        })
        .from(keywordRanks)
        .where(and(eq(keywordRanks.appId, appId), gte(keywordRanks.date, since)))
        .orderBy(asc(keywordRanks.date))
        .all();
    },
  };
}
export type AsoRepo = ReturnType<typeof createAsoRepo>;
