import { describe, expect, it } from 'vitest';
import type { CompetitorChange } from '@daybreak/contracts';
import { asoAlerts, rankMove } from './aso-alerts';

const ME = 'me';
const app = (id: string, name: string) => ({ id, name, rating: 4.5, ratings: 100, iconUrl: null });
const row = (date: string, rank: number | null, top: string[], keyword = 'plant care') => ({
  keyword,
  country: 'us',
  date,
  rank,
  raw: top.map((id) => app(id, id === ME ? 'Fernly' : id[0]?.toUpperCase() + id.slice(1))),
});

describe('rank moves', () => {
  it('finds who moved above you inside the top 10', () => {
    const m = rankMove(
      [
        row('2026-12-01', 3, ['a', 'b', ME, 'planta', 'greg']),
        row('2026-12-07', 4, ['a', 'b', 'planta', ME, 'greg']),
        row('2026-12-08', 5, ['a', 'planta', 'b', 'greg', ME]),
      ],
      'plant care',
      ME,
    );
    expect(m).toMatchObject({ rank: 5, was: 3, change: -2, dayChange: -1 });
    expect(m.passedBy.map((p) => p.name)).toEqual(['Planta', 'Greg']);
  });

  it('knows nothing about passers when you were outside the top 10', () => {
    const m = rankMove(
      [row('2026-12-01', 14, ['a', 'b']), row('2026-12-08', 40, ['c', 'a'])],
      'plant care',
      ME,
    );
    expect(m).toMatchObject({ change: -26, dayChange: null, passedBy: [] });
  });
});

const NOW = Date.UTC(2026, 11, 8, 9);
const shipped: CompetitorChange = {
  appId: 'fernly',
  competitorId: 'planta',
  competitorName: 'Planta',
  kind: 'version',
  title: 'Planta shipped 5.2',
  detail: '',
  at: Date.UTC(2026, 11, 1, 10),
};
const move = (keyword: string, rank: number | null, was: number | null, extra = {}) => ({
  appId: 'fernly',
  keyword,
  rank,
  was,
  change: (was ?? 201) - (rank ?? 201),
  dayChange: null,
  passedBy: [],
  ...extra,
});

describe('ASO alerts', () => {
  it('says who passed you and what they changed, and mentions other drops', () => {
    const [a] = asoAlerts({
      apps: [{ id: 'fernly', name: 'Fernly' }],
      moves: [
        move('plant care', 14, 6, { passedBy: [{ id: 'planta', name: 'Planta' }] }),
        move('houseplant', 19, 12),
        move('watering', 9, 8),
      ],
      conversion: [],
      rivalChanges: [shipped],
      now: NOW,
    });
    expect(a?.title).toBe('“plant care” fell from #6 to #14 for Fernly');
    expect(a?.why).toBe(
      'Planta shipped 5.2 on Tuesday. It now ranks above you. Also down: “houseplant” (#19).',
    );
  });

  it('catches a sharp overnight fall, and says so when no one visible passed you', () => {
    const [a] = asoAlerts({
      apps: [{ id: 'fernly', name: 'Fernly' }],
      moves: [move('plant care', 30, 18, { dayChange: -12 })],
      conversion: [],
      now: NOW,
    });
    expect(a?.title).toBe('“plant care” dropped 12 places overnight for Fernly');
    expect(a?.why).toMatch(/^No app in the top 10 moved past you/);
  });

  it('raises the worst per app and ignores small or thin changes', () => {
    const alerts = asoAlerts({
      apps: [
        { id: 'a', name: 'EatWise' },
        { id: 'b', name: 'MyLinks' },
      ],
      moves: [
        { ...move('recipes', 4, 2), appId: 'a' },
        { ...move('links', null, 171), appId: 'b' },
      ],
      conversion: [
        {
          appId: 'a',
          source: 'App Store search',
          pageViews: 200,
          gets: 20,
          prevPageViews: 200,
          prevGets: 40,
        },
        {
          appId: 'b',
          source: 'App Store browse',
          pageViews: 10,
          gets: 0,
          prevPageViews: 10,
          prevGets: 5,
        },
      ],
      now: NOW,
    });
    expect(alerts.map((x) => [x.appId, x.kind])).toEqual([
      ['a', 'conversion_drop'],
      ['b', 'rank_drop'],
    ]);
    expect(alerts[1]?.title).toBe('“links” fell out of search for MyLinks');
  });
});
