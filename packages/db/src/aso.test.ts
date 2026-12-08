import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDatabase } from './open';
import { createAppRepo } from './repos/apps';
import { createAsoRepo } from './repos/aso';

describe('aso repo', () => {
  it('replaces a funnel day whole and keeps one rank per keyword per day', async () => {
    const { db } = await openDatabase(join(await mkdtemp(join(tmpdir(), 'aso-')), 'd.sqlite'));
    const app = createAppRepo(db).create({
      name: 'EatWise',
      bundleId: null,
      packageName: null,
      ascAppId: null,
      ascCredentialId: null,
      playCredentialId: null,
      repoPath: null,
    });
    const aso = createAsoRepo(db);
    const row = (source: string, impressions: number) => ({
      source,
      impressions,
      pageViews: 1,
      gets: 0,
      raw: null,
    });
    aso.putFunnelDay(app.id, '2026-11-20', [
      row('App Store search', 10),
      row('App Store browse', 5),
    ]);
    aso.putFunnelDay(app.id, '2026-11-20', [row('App Store search', 12)]);
    expect(aso.funnel(app.id, '2026-11-01', '2026-11-30')).toEqual([
      {
        appId: app.id,
        date: '2026-11-20',
        source: 'App Store search',
        impressions: 12,
        pageViews: 1,
        gets: 0,
      },
    ]);
    expect(aso.latestFunnelDate(app.id)).toBe('2026-11-20');

    const r = {
      appId: app.id,
      keyword: 'meal planner',
      country: 'us',
      date: '2026-11-20',
      raw: [],
    };
    aso.putRank({ ...r, rank: 14 });
    aso.putRank({ ...r, rank: 9 });
    expect(aso.ranks(app.id, '2026-11-01')).toEqual([
      { keyword: 'meal planner', country: 'us', date: '2026-11-20', rank: 9, raw: [] },
    ]);
  });

  it('sums territory days over a range, biggest first, replacing a day whole', async () => {
    const { db } = await openDatabase(join(await mkdtemp(join(tmpdir(), 'aso-')), 'd.sqlite'));
    const app = createAppRepo(db).create({
      name: 'EatWise',
      bundleId: null,
      packageName: null,
      ascAppId: null,
      ascCredentialId: null,
      playCredentialId: null,
      repoPath: null,
    });
    const aso = createAsoRepo(db);
    const t = (territory: string, impressions: number, gets = 1) => ({
      territory,
      impressions,
      pageViews: 10,
      gets,
      raw: null,
    });
    aso.putTerritoryDay(app.id, '2026-11-20', [t('US', 50), t('DE', 40)]);
    aso.putTerritoryDay(app.id, '2026-11-21', [t('US', 5), t('DE', 40, 3)]);
    aso.putTerritoryDay(app.id, '2026-11-21', [t('US', 5), t('DE', 30, 3)]);
    aso.putTerritoryDay(app.id, '2026-12-01', [t('FR', 999)]);
    expect(aso.territories(app.id, '2026-11-20', '2026-11-30')).toEqual([
      { territory: 'DE', impressions: 70, pageViews: 20, gets: 4 },
      { territory: 'US', impressions: 55, pageViews: 20, gets: 2 },
    ]);
  });
});
