import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import type { App, AppEvent } from '@daybreak/contracts';
import type { AsoRepo, SettingsRepo } from '@daybreak/db';
import { readFunnel, readKeywords, setTrackedKeywords, syncAso } from './aso-sync';

const APP = '00000000-0000-4000-8000-0000000000a1';
const NOW = Date.UTC(2026, 10, 28, 12);

function setup(app: Partial<App>) {
  const values = new Map<string, unknown>();
  const settings = {
    get<T>(key: string, schema: z.ZodType<T>): T | null {
      const v = values.get(key);
      return v === undefined ? null : schema.parse(v);
    },
    set: (key: string, value: unknown) => void values.set(key, value),
  } as unknown as SettingsRepo;
  const ranks: {
    keyword: string;
    country: string;
    date: string;
    rank: number | null;
    raw: unknown;
  }[] = [];
  const aso = {
    putRank: (r: (typeof ranks)[number]) => void ranks.push(r),
    ranks: () => ranks,
    funnel: () => [],
    latestFunnelDate: () => null,
    putFunnelDay: () => undefined,
  } as unknown as AsoRepo;
  const events: AppEvent[] = [];
  const full = { id: APP, name: 'EatWise', ascAppId: '123', ascCredentialId: null, ...app } as App;
  const searched: string[] = [];
  const deps = {
    apps: { list: () => [full], get: (id: string) => (id === APP ? full : null) },
    aso,
    settings,
    secret: async () => {
      throw new Error('no key in this test');
    },
    emit: (e: AppEvent) => void events.push(e),
    sleep: async () => undefined,
    now: () => NOW,
    fetch: (async (u: string) => {
      const term = new URL(u).searchParams.get('term') ?? '';
      searched.push(term);
      const results =
        term === 'meal planner'
          ? [
              { trackId: 9, trackName: 'Mealime' },
              { trackId: 123, trackName: 'EatWise' },
            ]
          : [{ trackId: 9, trackName: 'Mealime' }];
      return new Response(JSON.stringify({ resultCount: results.length, results }));
    }) as unknown as typeof fetch,
  };
  return { deps, settings, events, searched };
}

describe('ASO sync in the worker', () => {
  it('checks tracked keywords once a day and records where the app ranks', async () => {
    const { deps, settings, events, searched } = setup({});
    setTrackedKeywords(settings, APP, {
      country: 'us',
      keywords: ['Meal Planner', 'recipes', 'recipes'],
    });
    await syncAso(APP, deps);
    expect(searched).toEqual(['meal planner', 'recipes']);
    const k = readKeywords(APP, false, deps);
    expect(k.keywords.map((x) => [x.keyword, x.rank])).toEqual([
      ['meal planner', 2],
      ['recipes', null],
    ]);
    expect(events).toEqual([{ type: 'aso.synced', appId: APP, failed: false }]);
    await syncAso(APP, deps);
    expect(searched).toHaveLength(2);
  });

  it('checks again the same day when today’s rows were saved without icons', async () => {
    const { deps, settings, searched } = setup({});
    setTrackedKeywords(settings, APP, { country: 'us', keywords: ['recipes'] });
    settings.set(`aso.kwstatus:${APP}`, { at: NOW, error: null });
    await syncAso(APP, deps);
    expect(searched).toEqual(['recipes']);
    await syncAso(APP, deps);
    expect(searched).toEqual(['recipes']);
  });

  it('says what setup is missing for the funnel', () => {
    expect(readFunnel(APP, 7, setup({ ascCredentialId: null }).deps).setup).toBe('needs_asc');
    expect(readFunnel(APP, 7, setup({ ascCredentialId: 'c1' }).deps).setup).toBe('off');
  });
});
