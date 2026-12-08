import { expect, it } from 'vitest';
import type {
  AsoFunnel,
  AsoImpact,
  AsoInsights,
  AsoKeywords,
  AsoOverview,
} from '@daybreak/contracts';
import { answers, overviewAnswer } from './chapters';

const counts = (impressions: number, pageViews: number, gets: number) => ({
  impressions,
  pageViews,
  gets,
});
const funnel = (setup: AsoFunnel['setup'], now = 1200, before = 1000): AsoFunnel => ({
  setup,
  days: [],
  totals: counts(now, 100, 40),
  previous: counts(before, 100, 40),
  sources: [],
  daysAvailable: 30,
  lastSyncedAt: null,
  lastError: null,
});
const keywords = (ranks: (number | null)[]): AsoKeywords => ({
  country: 'us',
  keywords: ranks.map((rank, i) => ({
    keyword: `t${i}`,
    rank,
    change: null,
    checkedOn: '2026-12-01',
    history: [],
    top: [],
  })),
  competitors: [],
  checking: false,
  lastError: null,
});
const insights = (fixes: string[]): AsoInsights => ({
  audit: {
    version: 'next',
    findings: fixes.map((title) => ({
      id: title,
      severity: 'fix' as const,
      field: 'keywords' as const,
      title,
      detail: '',
    })),
    usage: { name: 6, subtitle: 20, keywords: 50 },
    terms: [],
    cleanedKeywords: null,
    canApply: true,
  },
  ideas: [
    { term: 'a', source: 'near_miss', why: '', rank: 18, tracked: false },
    { term: 'b', source: 'starter', why: '', rank: null, tracked: false },
  ],
  experiments: [],
  notes: [],
});
const change = (title: string, verdict: AsoImpact['changes'][number]['verdict'], gets = 0.34) => ({
  planId: title,
  kind: 'listing' as const,
  title,
  at: 1,
  date: '2026-11-20',
  verdict,
  daysBefore: 14,
  daysAfter: 2,
  metrics: [{ key: 'gets' as const, before: 35, after: 47, change: gets }],
  ranks: null,
  overlaps: false,
  note: null,
});
const base = {
  name: 'Fernly',
  days: 30,
  funnel: undefined,
  keywords: undefined,
  insights: undefined,
  impact: undefined,
};

it('answers “are people finding you” with reach, its trend and conversion', () => {
  expect(answers({ ...base, funnel: funnel('ready') })['aso-funnel']).toEqual({
    tone: 'good',
    text: 'Fernly showed up 1,200 times in the last 30 days, 20% more than the 30 days before. 40% of visitors downloaded.',
  });
  expect(answers({ ...base, funnel: funnel('ready', 1020) })['aso-funnel']?.tone).toBe('neutral');
  expect(answers({ ...base, funnel: funnel('off') })['aso-funnel']?.text).toMatch(
    /Turn on App Store analytics/,
  );
});

it('counts top-10 and close terms, and says when nothing is tracked', () => {
  expect(answers({ ...base, keywords: keywords([3, 8, 15, 40]) })['aso-keywords']?.text).toBe(
    '2 of 4 terms are in the top 10, and 1 more is close (11–30).',
  );
  expect(answers({ ...base, keywords: keywords([]) })['aso-keywords']?.text).toMatch(
    /not tracking any search terms/,
  );
});

it('leads the listing answer with the first fix and counts new ideas, not starters', () => {
  expect(answers({ ...base, insights: insights(['Spaces after commas']) })['aso-audit']).toEqual({
    tone: 'bad',
    text: 'One fix: spaces after commas. 1 new search term to try.',
  });
  expect(answers({ ...base, insights: insights([]) })['aso-audit']?.tone).toBe('good');
});

it('reports the latest judged change when the newest is too new to judge', () => {
  const impact: AsoImpact = {
    setup: 'ready',
    changes: [change('New screenshots', 'too_early'), change('New subtitle', 'better')],
  };
  expect(answers({ ...base, impact })['aso-impact']).toEqual({
    tone: 'good',
    text: '“New screenshots” is too new to judge; downloads are up 34% since “New subtitle”.',
  });
  expect(
    answers({ ...base, impact: { setup: 'ready', changes: [change('X', 'worse', -0.2)] } })[
      'aso-impact'
    ],
  ).toEqual({ tone: 'bad', text: 'Downloads are down 20% since “X”.' });
});

it('sums every ready app for the overview and names the one that needs a look', () => {
  const app = (name: string, gets: number, prevGets: number) => ({
    appId: name,
    name,
    setup: 'ready' as const,
    totals: counts(1000, 100, gets),
    previous: counts(900, 100, prevGets),
    daysAvailable: 30,
    trackedKeywords: 3,
  });
  const o: AsoOverview = {
    apps: [app('Fernly', 67, 40), app('Tidepool', 40, 50)],
    movers: [],
    sharedCompetitors: [],
  };
  expect(overviewAnswer(o)).toEqual({
    tone: 'bad',
    text: 'Your 2 apps showed up 2,000 times in the last 30 days, 11% more than the 30 days before. Fernly grew most: downloads up 68%. Tidepool needs a look: downloads down 20%.',
  });
  expect(overviewAnswer({ ...o, apps: [] })).toBeNull();
});
