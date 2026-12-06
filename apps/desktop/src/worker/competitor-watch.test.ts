import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import type { App } from '@daybreak/contracts';
import type { AsoRepo, SettingsRepo } from '@daybreak/db';
import type { StoreAppDetail } from '@daybreak/connector-app-store-connect';
import { setTrackedKeywords } from './aso-sync';
import { competitorChanges, competitorWatchDue, watchCompetitors } from './competitor-watch';

const A = '00000000-0000-4000-8000-0000000000a1';
const DAY = 86_400_000;

function setup() {
  const values = new Map<string, unknown>();
  const settings = {
    get<T>(key: string, schema: z.ZodType<T>): T | null {
      const v = values.get(key);
      return v === undefined ? null : schema.parse(v);
    },
    set: (key: string, value: unknown) => void values.set(key, value),
  } as unknown as SettingsRepo;
  const top = ['111', '42', '77'].map((id) => ({
    id,
    name: `App ${id}`,
    rating: 4.5,
    ratings: 100,
  }));
  const aso = {
    ranks: () => [{ keyword: 'budget', country: 'us', date: '2026-12-01', rank: 3, raw: top }],
  } as unknown as AsoRepo;
  const apps = [{ id: A, name: 'Tally', ascAppId: '111', ascCredentialId: 'c' }] as App[];
  setTrackedKeywords(settings, A, { country: 'us', keywords: ['budget'] });
  let now = Date.UTC(2026, 11, 1, 9);
  let version = '4.1';
  const asked: string[][] = [];
  const lookup = async (ids: string[]): Promise<StoreAppDetail[]> => {
    asked.push(ids);
    return ids.map((id) => ({
      id,
      name: `App ${id}`,
      seller: null,
      rating: 4.5,
      ratings: 100,
      price: 'Free',
      genre: null,
      iconUrl: null,
      description: 'Same text',
      releaseNotes: id === '42' ? 'Dark mode' : null,
      version: id === '42' ? version : '1.0',
      updatedAt: null,
      screenshots: 5,
      url: null,
    }));
  };
  const deps = {
    apps: { list: () => apps, get: (id: string) => apps.find((a) => a.id === id) ?? null },
    aso,
    settings,
    lookup,
    now: () => now,
  };
  return {
    deps,
    asked,
    later: (ms: number, v?: string) => {
      now += ms;
      if (v) version = v;
    },
  };
}

describe('competitor watch', () => {
  it('watches rivals (never your own apps) and logs what changed on the next look', async () => {
    const { deps, asked, later } = setup();
    expect(competitorWatchDue(deps)).toBe(true);
    expect(await watchCompetitors(deps)).toEqual([]);
    expect(asked[0]).toEqual(['42', '77']);
    expect(competitorWatchDue(deps)).toBe(false);

    later(DAY, '4.2');
    expect(competitorWatchDue(deps)).toBe(true);
    const found = await watchCompetitors(deps);
    expect(found.map((c) => [c.competitorId, c.kind, c.title])).toEqual([
      ['42', 'version', 'App 42 shipped 4.2'],
    ]);
    expect(competitorChanges(deps, A)).toHaveLength(1);
  });

  it('forgets changes after two weeks', async () => {
    const { deps, later } = setup();
    await watchCompetitors(deps);
    later(DAY, '4.2');
    await watchCompetitors(deps);
    later(15 * DAY);
    await watchCompetitors(deps);
    expect(competitorChanges(deps)).toEqual([]);
  });
});
