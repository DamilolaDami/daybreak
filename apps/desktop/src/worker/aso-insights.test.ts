import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import type { App } from '@daybreak/contracts';
import type { AsoRepo, FunnelDayRow, KeywordRankRow, SettingsRepo } from '@daybreak/db';
import { asoOverview, briefAsoAlerts } from './aso-insights';
import { setTrackedKeywords } from './aso-sync';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
const NOW = Date.UTC(2026, 10, 28, 12);

function setup() {
  const values = new Map<string, unknown>();
  const settings = {
    get<T>(key: string, schema: z.ZodType<T>): T | null {
      const v = values.get(key);
      return v === undefined ? null : schema.parse(v);
    },
    set: (key: string, value: unknown) => void values.set(key, value),
  } as unknown as SettingsRepo;
  const top = (ids: string[]) =>
    ids.map((id) => ({ id, name: `App ${id}`, rating: 4.5, ratings: 100 }));
  const ranks: Record<string, KeywordRankRow[]> = {
    [A]: [
      { keyword: 'meal planner', country: 'us', date: '2026-11-20', rank: 4, raw: top(['x']) },
      {
        keyword: 'meal planner',
        country: 'us',
        date: '2026-11-27',
        rank: 12,
        raw: top(['x', 'y']),
      },
    ],
    [B]: [{ keyword: 'links', country: 'us', date: '2026-11-27', rank: 3, raw: top(['x', '555']) }],
  };
  const funnel: Record<string, FunnelDayRow[]> = {
    [A]: [
      ...['2026-11-16', '2026-11-17'].map((date) => ({
        appId: A,
        date,
        source: 'App Store search',
        impressions: 500,
        pageViews: 100,
        gets: 20,
      })),
      ...['2026-11-24', '2026-11-25'].map((date) => ({
        appId: A,
        date,
        source: 'App Store search',
        impressions: 500,
        pageViews: 100,
        gets: 8,
      })),
    ],
  };
  const aso = {
    ranks: (id: string) => ranks[id] ?? [],
    funnel: (id: string) => funnel[id] ?? [],
    latestFunnelDate: (id: string) => (funnel[id] ? '2026-11-25' : null),
  } as unknown as AsoRepo;
  const apps = [
    { id: A, name: 'EatWise', ascAppId: '111', ascCredentialId: 'c' },
    { id: B, name: 'MyLinks', ascAppId: '555', ascCredentialId: 'c' },
  ] as App[];
  setTrackedKeywords(settings, A, { country: 'us', keywords: ['meal planner'] });
  setTrackedKeywords(settings, B, { country: 'us', keywords: ['links'] });
  return {
    apps: { list: () => apps, get: (id: string) => apps.find((a) => a.id === id) ?? null },
    aso,
    settings,
    now: () => NOW,
  };
}

describe('Search & ASO across apps', () => {
  it('lists movers and competitors shared between apps, never your own apps', () => {
    const o = asoOverview(setup());
    expect(o.movers).toEqual([
      { appId: A, appName: 'EatWise', keyword: 'meal planner', rank: 12, change: -8 },
    ]);
    // App 555 is MyLinks itself, so only "x" counts as shared.
    expect(o.sharedCompetitors.map((c) => [c.id, c.appIds.length])).toEqual([['x', 2]]);
    expect(o.apps.map((a) => a.setup)).toEqual(['ready', 'off']);
  });

  it('raises the brief’s worst search problem per app', () => {
    const alerts = briefAsoAlerts(setup());
    expect(alerts.map((a) => [a.appId, a.kind])).toEqual([[A, 'conversion_drop']]);
  });
});
