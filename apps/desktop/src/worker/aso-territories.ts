import { z } from 'zod';
import { dayRange } from '@daybreak/core';
import type { TerritoryRow } from '@daybreak/connector-app-store-connect';
import type { TerritoryTotal } from '@daybreak/db';
import type { AsoDeps } from './aso-sync';

/** Segments of one instance can repeat a day+territory; add them up per day. */
export function saveTerritories(
  appId: string,
  processingDate: string,
  rows: TerritoryRow[],
  deps: Pick<AsoDeps, 'aso'>,
) {
  const byDate = new Map<string, Map<string, TerritoryRow>>();
  for (const r of rows) {
    const day = byDate.get(r.date) ?? new Map<string, TerritoryRow>();
    const m = day.get(r.territory);
    day.set(
      r.territory,
      m
        ? {
            ...m,
            impressions: m.impressions + r.impressions,
            pageViews: m.pageViews + r.pageViews,
            gets: m.gets + r.gets,
          }
        : r,
    );
    byDate.set(r.date, day);
  }
  for (const [date, day] of byDate)
    deps.aso.putTerritoryDay(
      appId,
      date,
      [...day.values()].map(({ date: _d, ...r }) => ({ ...r, raw: { processingDate, ...r } })),
    );
}

export const TerritoriesInputSchema = z.object({
  appId: z.string().uuid(),
  days: z.number().int().min(7).max(90).default(30),
});

/** Each territory's funnel over the last `days` report days, biggest first (for main). */
export function territoryTotals(
  raw: unknown,
  deps: Pick<AsoDeps, 'aso' | 'now'>,
): { days: number; territories: TerritoryTotal[] } {
  const { appId, days } = TerritoriesInputSchema.parse(raw);
  // The same window as the funnel totals, so the numbers add up across the page.
  const range = dayRange(days, deps.now?.() ?? Date.now());
  return {
    days,
    territories: deps.aso.territories(appId, range[0] ?? '', range.at(-1) ?? ''),
  };
}
