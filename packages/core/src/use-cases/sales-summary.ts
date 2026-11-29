import {
  SalesMetricsSchema,
  type Money,
  type SalesDay,
  type SalesMetrics,
  type SalesTotals,
} from '@daybreak/contracts';

const DAY = 86_400_000;

/** YYYY-MM-DD for a UTC epoch-ms instant. */
export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The `days` calendar days ending yesterday (UTC), oldest first. */
export function dayRange(days: number, now: number, endOffset = 1): string[] {
  const end = Date.UTC(
    new Date(now).getUTCFullYear(),
    new Date(now).getUTCMonth(),
    new Date(now).getUTCDate(),
  );
  return Array.from({ length: days }, (_, i) => isoDay(end - (endOffset + days - 1 - i) * DAY));
}

/** Stored JSON back to metrics; a row that no longer validates counts as missing. */
export function parseMetrics(raw: unknown): SalesMetrics | null {
  const r = SalesMetricsSchema.safeParse(raw);
  return r.success ? r.data : null;
}

function addMoney(into: Map<string, bigint>, list: Money[]) {
  for (const m of list) into.set(m.currency, (into.get(m.currency) ?? 0n) + BigInt(m.micros));
}
const moneyList = (m: Map<string, bigint>): Money[] =>
  [...m]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, micros]) => ({ currency, micros: Number(micros) }));

/** Sum days without ever mixing currencies. Money uses bigint, so no float drift. */
export function totalSales(days: SalesDay[]): SalesTotals {
  const proceeds = new Map<string, bigint>();
  const sales = new Map<string, bigint>();
  const t = {
    firstTimeDownloads: 0,
    redownloads: 0,
    updates: 0,
    appRefundUnits: 0,
    inAppPurchaseUnits: 0,
  };
  let daysAvailable = 0;
  let moneyComplete = true;
  for (const d of days) {
    if (d.status !== 'available' || !d.metrics) continue;
    daysAvailable++;
    t.firstTimeDownloads += d.metrics.firstTimeDownloads;
    t.redownloads += d.metrics.redownloads;
    t.updates += d.metrics.updates;
    t.appRefundUnits += d.metrics.appRefundUnits;
    t.inAppPurchaseUnits += d.metrics.inAppPurchaseUnits;
    addMoney(proceeds, d.metrics.proceeds);
    addMoney(sales, d.metrics.customerSales);
    if (!d.metrics.moneyTotalsComplete) moneyComplete = false;
  }
  return {
    ...t,
    proceeds: moneyList(proceeds),
    customerSales: moneyList(sales),
    daysAvailable,
    moneyComplete,
  };
}

/**
 * One entry per day in `dates`. Rows for several apps on the same day are
 * added together (Today's cross-app view); absent days are `missing`.
 */
export function salesSeries(
  dates: string[],
  rows: { date: string; status: 'available' | 'unavailable'; raw: unknown }[],
): SalesDay[] {
  const byDate = new Map<string, typeof rows>();
  for (const r of rows) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]);
  return dates.map((date) => {
    const found = byDate.get(date) ?? [];
    const available = found
      .filter((r) => r.status === 'available')
      .map((r) => parseMetrics(r.raw))
      .filter((m): m is SalesMetrics => m !== null);
    if (available.length === 0) {
      return {
        date,
        status: found.some((r) => r.status === 'unavailable') ? 'unavailable' : 'missing',
        metrics: null,
      };
    }
    if (available.length === 1) return { date, status: 'available', metrics: available[0] ?? null };
    const t = totalSales(available.map((metrics) => ({ date, status: 'available', metrics })));
    return {
      date,
      status: 'available',
      metrics: {
        firstTimeDownloads: t.firstTimeDownloads,
        redownloads: t.redownloads,
        updates: t.updates,
        appRefundUnits: t.appRefundUnits,
        inAppPurchaseUnits: t.inAppPurchaseUnits,
        otherUnits: available.reduce((n, m) => n + m.otherUnits, 0),
        proceeds: t.proceeds,
        customerSales: t.customerSales,
        matchedRows: available.reduce((n, m) => n + m.matchedRows, 0),
        unquantifiedAdjustmentRows: available.reduce((n, m) => n + m.unquantifiedAdjustmentRows, 0),
        moneyTotalsComplete: t.moneyComplete,
      },
    };
  });
}

/**
 * Which report dates to (re)fetch: never-fetched days, plus recent days Apple
 * hadn't published yet. Old "unavailable" days are retried at most daily.
 */
export function datesToFetch(
  dates: string[],
  fetched: Map<string, { status: 'available' | 'unavailable'; fetchedAt: number }>,
  now: number,
): string[] {
  const recent = new Set(dates.slice(-3));
  return dates.filter((d) => {
    const f = fetched.get(d);
    if (!f) return true;
    if (f.status === 'available') return false;
    const age = now - f.fetchedAt;
    return recent.has(d) ? age > 3 * 3_600_000 : age > 24 * 3_600_000;
  });
}
