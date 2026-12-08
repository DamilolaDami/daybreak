import { describe, expect, it } from 'vitest';
import type { AsoRepo } from '@daybreak/db';
import { saveTerritories, territoryTotals } from './aso-territories';

const APP = '00000000-0000-4000-8000-0000000000a1';

describe('territories in the worker', () => {
  it('adds up rows repeated across segments, one write per day', () => {
    const puts: { date: string; rows: { territory: string; impressions: number }[] }[] = [];
    const aso = {
      putTerritoryDay: (
        _: string,
        date: string,
        rows: { territory: string; impressions: number }[],
      ) => void puts.push({ date, rows }),
    } as unknown as AsoRepo;
    const r = (date: string, territory: string, impressions: number) => ({
      date,
      territory,
      impressions,
      pageViews: 1,
      gets: 0,
    });
    saveTerritories(
      APP,
      '2026-11-22',
      [r('2026-11-20', 'DE', 5), r('2026-11-20', 'DE', 7), r('2026-11-21', 'US', 3)],
      { aso },
    );
    expect(puts.map((p) => [p.date, p.rows.map((x) => [x.territory, x.impressions])])).toEqual([
      ['2026-11-20', [['DE', 12]]],
      ['2026-11-21', [['US', 3]]],
    ]);
  });

  it('reads the same 30-day window as the funnel', () => {
    let asked: string[] = [];
    const aso = {
      territories: (_: string, from: string, to: string) => {
        asked = [from, to];
        return [];
      },
    } as unknown as AsoRepo;
    const now = Date.UTC(2026, 11, 8, 12);
    expect(territoryTotals({ appId: APP }, { aso, now: () => now })).toEqual({
      days: 30,
      territories: [],
    });
    expect(asked).toEqual(['2026-11-08', '2026-12-07']);
  });
});
