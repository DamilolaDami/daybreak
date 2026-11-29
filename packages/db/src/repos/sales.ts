import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import type { DB } from '../open';
import { salesDays } from '../schema';

export type SalesStore = 'app_store' | 'google_play';

export interface SalesDayRow {
  appId: string;
  store: SalesStore;
  date: string;
  status: 'available' | 'unavailable';
  /** Unvalidated JSON; callers parse it with SalesMetricsSchema. */
  raw: unknown;
  fetchedAt: number;
}

const toRow = (r: typeof salesDays.$inferSelect): SalesDayRow => ({
  appId: r.appId,
  store: r.store,
  date: r.date,
  status: r.status,
  raw: r.rawJson,
  fetchedAt: r.fetchedAt,
});

/** Daily sales per app and store. The worker is the only writer. */
export function createSalesRepo(db: DB) {
  return {
    upsert(row: {
      appId: string;
      store?: SalesStore;
      date: string;
      status: SalesDayRow['status'];
      raw: unknown;
      fetchedAt: number;
    }) {
      db.insert(salesDays)
        .values({
          appId: row.appId,
          store: row.store ?? 'app_store',
          date: row.date,
          status: row.status,
          rawJson: row.raw,
          fetchedAt: row.fetchedAt,
        })
        .onConflictDoUpdate({
          target: [salesDays.appId, salesDays.store, salesDays.date],
          set: { status: row.status, rawJson: row.raw, fetchedAt: row.fetchedAt },
        })
        .run();
    },
    /** Rows for these apps in one store between two dates (inclusive), oldest first. */
    range(
      appIds: string[],
      from: string,
      to: string,
      store: SalesStore = 'app_store',
    ): SalesDayRow[] {
      if (appIds.length === 0) return [];
      return db
        .select()
        .from(salesDays)
        .where(
          and(
            inArray(salesDays.appId, appIds),
            eq(salesDays.store, store),
            gte(salesDays.date, from),
            lte(salesDays.date, to),
          ),
        )
        .orderBy(asc(salesDays.date))
        .all()
        .map(toRow);
    },
    /** The newest date any of these apps has a published report for, in one store. */
    latestAvailable(appIds: string[], store: SalesStore = 'app_store'): string | null {
      if (appIds.length === 0) return null;
      const r = db
        .select({ date: sql<string | null>`max(${salesDays.date})` })
        .from(salesDays)
        .where(
          and(
            inArray(salesDays.appId, appIds),
            eq(salesDays.store, store),
            eq(salesDays.status, 'available'),
          ),
        )
        .get();
      return r?.date ?? null;
    },
    lastFetchedAt(appIds: string[], store: SalesStore = 'app_store'): number | null {
      if (appIds.length === 0) return null;
      const r = db
        .select({ at: sql<number | null>`max(${salesDays.fetchedAt})` })
        .from(salesDays)
        .where(and(inArray(salesDays.appId, appIds), eq(salesDays.store, store)))
        .get();
      return r?.at ?? null;
    },
  };
}
export type SalesRepo = ReturnType<typeof createSalesRepo>;
