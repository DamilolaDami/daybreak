import { z } from 'zod';
import {
  RankedAppSchema,
  type AsoFunnel,
  type AsoKeywords,
  type KeywordRank,
  type RankedApp,
} from '@daybreak/contracts';

type Counts = AsoFunnel['totals'];
const zero = (): Counts => ({ impressions: 0, pageViews: 0, gets: 0 });
const add = (a: Counts, b: Counts): Counts => ({
  impressions: a.impressions + b.impressions,
  pageViews: a.pageViews + b.pageViews,
  gets: a.gets + b.gets,
});

export interface FunnelRowIn extends Counts {
  date: string;
  source: string;
}

/**
 * Days and sources for the chosen range, plus the same-length range before
 * it. A day with no stored rows is "no report", never zero.
 */
export function funnelSummary(input: {
  rows: FunnelRowIn[];
  /** The range, oldest first. */
  dates: string[];
  /** The range just before, same length. */
  previousDates: string[];
  setup: AsoFunnel['setup'];
  lastSyncedAt: number | null;
  lastError: string | null;
}): AsoFunnel {
  const byDay = new Map<string, Counts>();
  const bySource = new Map<string, Counts>();
  const inRange = new Set(input.dates);
  const inPrev = new Set(input.previousDates);
  let previous = zero();
  for (const r of input.rows) {
    if (inRange.has(r.date)) {
      byDay.set(r.date, add(byDay.get(r.date) ?? zero(), r));
      bySource.set(r.source, add(bySource.get(r.source) ?? zero(), r));
    } else if (inPrev.has(r.date)) previous = add(previous, r);
  }
  const days = input.dates.map((date) => ({ date, counts: byDay.get(date) ?? null }));
  return {
    setup: input.setup,
    days,
    totals: [...byDay.values()].reduce(add, zero()),
    previous,
    sources: [...bySource]
      .map(([source, c]) => ({ source, ...c }))
      .sort((a, b) => b.impressions - a.impressions || b.pageViews - a.pageViews),
    daysAvailable: days.filter((d) => d.counts).length,
    lastSyncedAt: input.lastSyncedAt,
    lastError: input.lastError,
  };
}

const TopSchema = z.array(RankedAppSchema);

export interface RankRowIn {
  keyword: string;
  country: string;
  date: string;
  rank: number | null;
  raw: unknown;
}

/**
 * Each tracked keyword's latest rank, its 7-day change and history, and the
 * apps that keep showing up above you across your keywords.
 */
export function keywordSummary(input: {
  rows: RankRowIn[];
  keywords: string[];
  country: string;
  ascAppId: string | null;
  checking: boolean;
  lastError: string | null;
}): AsoKeywords {
  const mine = input.rows.filter((r) => r.country === input.country);
  const seen = new Map<string, RankedApp & { appearances: number }>();
  const keywords: KeywordRank[] = input.keywords.map((keyword) => {
    const rows = mine
      .filter((r) => r.keyword === keyword)
      .sort((a, b) => a.date.localeCompare(b.date));
    const last = rows.at(-1);
    const weekAgo = last ? rows.filter((r) => r.date <= shiftDay(last.date, -7)).at(-1) : undefined;
    const top = TopSchema.safeParse(last?.raw).data?.slice(0, 10) ?? [];
    for (const a of top) {
      if (a.id === input.ascAppId) continue;
      const s = seen.get(a.id);
      seen.set(a.id, { ...a, appearances: (s?.appearances ?? 0) + 1 });
    }
    // Positions gained: dropping from 12 to 5 is +7. Off the chart counts as 201.
    const pos = (r: number | null) => r ?? 201;
    return {
      keyword,
      rank: last?.rank ?? null,
      change: last && weekAgo ? pos(weekAgo.rank) - pos(last.rank) : null,
      checkedOn: last?.date ?? null,
      history: rows.slice(-30).map((r) => ({ date: r.date, rank: r.rank })),
      top,
    };
  });
  return {
    country: input.country,
    keywords,
    competitors: [...seen.values()]
      .sort((a, b) => b.appearances - a.appearances || b.ratings - a.ratings)
      .slice(0, 10),
    checking: input.checking,
    lastError: input.lastError,
  };
}

function shiftDay(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
