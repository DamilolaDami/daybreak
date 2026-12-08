import { expect, it } from 'vitest';
import type { AsoFunnel, AsoImpact, AsoInsights, AsoKeywords } from '@daybreak/contracts';
import { nextSteps } from './NextSteps';

const zero = { impressions: 0, pageViews: 0, gets: 0 };
const funnel = (setup: AsoFunnel['setup']): AsoFunnel => ({
  setup,
  days: [],
  totals: zero,
  previous: zero,
  sources: [],
  daysAvailable: 0,
  lastSyncedAt: null,
  lastError: null,
});
const row = (keyword: string, rank: number | null) => ({
  keyword,
  rank,
  change: null,
  checkedOn: '2026-11-28',
  history: [],
  top: [],
});
const keywords = (ranks: (number | null)[]): AsoKeywords => ({
  country: 'us',
  keywords: ranks.map((r, i) => row(`term ${i}`, r)),
  competitors: [],
  checking: false,
  lastError: null,
});
const finding = (title: string) => ({
  id: title,
  severity: 'fix' as const,
  field: 'keywords' as const,
  title,
  detail: '',
});
const insights = (titles: string[]): AsoInsights => ({
  audit: {
    version: 'live',
    findings: titles.map(finding),
    usage: { name: 10, subtitle: 10, keywords: 10 },
    terms: [],
    cleanedKeywords: null,
    canApply: false,
  },
  ideas: [],
  experiments: [],
  notes: [],
});
const impact = (verdict: 'better' | 'worse' | 'too_early' | 'flat', daysAfter = 9): AsoImpact => ({
  setup: 'ready',
  changes: [
    {
      planId: 'p1',
      kind: 'listing',
      title: 'New subtitle',
      at: 1,
      date: '2026-11-20',
      verdict,
      daysBefore: 14,
      daysAfter,
      metrics: [{ key: 'gets', before: 100, after: 120, change: 0.2 }],
      ranks: null,
      overlaps: false,
      note: null,
    },
  ],
});
const base = {
  name: 'Fernly',
  funnel: funnel('ready'),
  keywords: undefined,
  insights: undefined,
  impact: undefined,
};

it('puts setup first, then listing fixes, then the latest change, at most three', () => {
  const steps = nextSteps({
    ...base,
    funnel: funnel('off'),
    insights: insights(['Spaces after commas', 'Name repeated']),
    impact: impact('better'),
    keywords: keywords([15]),
  });
  expect(steps.map((s) => s.id)).toEqual(['setup', 'fix', 'impact']);
  expect(steps[1]?.text).toBe(
    'Your listing has 2 things costing you search traffic, starting with spaces after commas.',
  );
  expect(steps[2]?.text).toBe('Since “New subtitle”, downloads are up 20%.');
  expect(steps[0]?.target).toBe('aso-funnel');
});

it('says when a change is too new to judge, and skips a flat one', () => {
  expect(nextSteps({ ...base, impact: impact('too_early', 6) })[0]?.text).toBe(
    '“New subtitle” is too new to judge. Check back in 1 day.',
  );
  expect(nextSteps({ ...base, impact: impact('flat') })).toEqual([]);
});

it('asks for search terms when none are tracked, or points at the ones close to the first screen', () => {
  expect(nextSteps({ ...base, keywords: keywords([]) })[0]?.action).toBe('Add search terms');
  const close = nextSteps({ ...base, keywords: keywords([3, 12, 25, 80, null]) });
  expect(close[0]?.text).toMatch(/^2 search terms rank 11–30\./);
  expect(close[0]?.target).toBe('aso-keywords');
  expect(nextSteps({ ...base, keywords: keywords([3]) })).toEqual([]);
});
