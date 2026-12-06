import { describe, expect, it } from 'vitest';
import {
  BriefRulesSchema,
  type PlanSummary,
  type Review,
  type SalesDay,
} from '@daybreak/contracts';
import { composeBrief, type BriefInput } from './compose-brief';

const NOW = Date.UTC(2026, 10, 29, 8);
const rules = BriefRulesSchema.parse({});
const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
let n = 0;
const review = (
  appId: string,
  rating: number,
  body = 'This app really helps me every single day.',
): Review =>
  ({
    id: `r${++n}`,
    appId,
    store: 'app_store',
    storeReviewId: `s${n}`,
    rating,
    title: null,
    body,
    locale: null,
    territory: null,
    appVersion: null,
    author: 'Sam',
    createdAt: NOW - n * 1000,
    status: 'new',
  }) as Review;
const sales = (counts: number[]): SalesDay[] =>
  counts.map((c, i) => ({
    date: `2026-11-${String(14 + i).padStart(2, '0')}`,
    status: 'available',
    metrics: {
      firstTimeDownloads: c,
      redownloads: 0,
      updates: 0,
      appRefundUnits: 0,
      inAppPurchaseUnits: 0,
      otherUnits: 0,
      proceeds: [],
      customerSales: [],
      matchedRows: 1,
      unquantifiedAdjustmentRows: 0,
      moneyTotalsComplete: true,
    },
  }));
const base = (over: Partial<BriefInput> = {}): BriefInput => ({
  apps: [
    { id: A, name: 'EatWise' },
    { id: B, name: 'Curio' },
  ],
  recent: [],
  waiting: [],
  plans: [],
  sales: [],
  setup: [],
  since: NOW - 86_400_000,
  ...over,
});

describe('daily brief', () => {
  it('says so plainly when nothing needs you', () => {
    const b = composeBrief(base(), rules, NOW);
    expect(b.headline).toBe('All quiet. Nothing needs you this morning');
    expect(b.top).toEqual([]);
    expect(b.apps.every((a) => a.mood === 'quiet')).toBe(true);
  });

  it('ranks a failed plan, then unhappy reviews, then drafts, then thank-yous', () => {
    const bad = review(A, 1, 'Crashes every time I open the scanner.');
    const b = composeBrief(
      base({
        recent: [bad, review(A, 5)],
        waiting: [bad, review(A, 5)],
        plans: [
          { id: 'p1', appId: B, title: 'Prepare Curio 1.0', status: 'partial' } as PlanSummary,
          { id: 'p2', appId: A, title: 'Update the listing', status: 'draft' } as PlanSummary,
        ],
      }),
      rules,
      NOW,
    );
    expect(b.top.map((t) => t.kind)).toEqual(['failed_plan', 'unhappy_reviews', 'plan']);
    expect(b.more).toBe(1);
    expect(b.top[1]?.why).toContain('Crashes every time');
    expect(b.headline).toBe('One plan still needs a fix');
  });

  it('puts an App Review rejection above everything else', () => {
    const bad = review(A, 1, 'Crashes every time I open the scanner.');
    const b = composeBrief(
      base({
        recent: [bad],
        waiting: [bad],
        plans: [
          { id: 'p1', appId: B, title: 'Prepare Curio 1.0', status: 'failed' } as PlanSummary,
        ],
        rejections: [
          { appId: B, versionId: 'v9', versionString: '1.0', state: 'METADATA_REJECTED', since: 1 },
        ],
      }),
      rules,
      NOW,
    );
    expect(b.top.map((t) => t.kind)).toEqual(['rejection', 'failed_plan', 'unhappy_reviews']);
    expect(b.headline).toBe('Apple rejected Curio 1.0');
    expect(b.top[0]?.why).toContain('no new build needed');
    expect(b.top[0]?.target).toEqual({ type: 'app', appId: B, tab: 'builds' });
  });

  it('turns a search alert into a task that opens the Search & ASO tab', () => {
    const b = composeBrief(
      base({
        asoAlerts: [
          {
            appId: A,
            kind: 'rank_drop',
            title: '“meal planner” dropped 8 places for EatWise',
            why: 'Now #18.',
            severity: 8,
          },
        ],
      }),
      rules,
      NOW,
    );
    expect(b.top[0]).toMatchObject({
      kind: 'aso',
      target: { type: 'app', appId: A, tab: 'aso' },
      score: 47,
    });
  });

  it('leaves out a rejection for a muted app', () => {
    const b = composeBrief(
      base({
        rejections: [
          { appId: B, versionId: 'v9', versionString: '1.0', state: 'REJECTED', since: 1 },
        ],
      }),
      { ...rules, mutedApps: [{ appId: B, until: NOW + 1 }] },
      NOW,
    );
    expect(b.top).toEqual([]);
  });

  it('tells each app’s story from sales and reviews, and flags a real drop', () => {
    const b = composeBrief(
      base({
        sales: [
          { appId: A, days: sales([6, 7, 5, 6, 8, 6, 7, 1]) },
          { appId: B, days: sales([1, 2, 1, 2, 1, 2, 1, 9]) },
        ],
        recent: [review(B, 5), review(B, 4)],
      }),
      rules,
      NOW,
    );
    const eat = b.apps.find((a) => a.appId === A);
    expect(eat?.mood).toBe('down');
    expect(eat?.story).toContain('1 first-time download on Saturday, down from about 6 a day.');
    expect(b.apps.find((a) => a.appId === B)?.story).toContain('2 new reviews, averaging 4.5★.');
    expect(b.top[0]).toMatchObject({ kind: 'downloads_drop', target: { tab: 'sales' } });
    expect(b.summary.filter((r) => r.strong).map((r) => r.text)).toEqual([
      '10 people',
      '2 new reviews',
    ]);
    expect(b.wins).toHaveLength(1);
  });

  it('applies mute rules: muted apps and short reviews are left out and counted', () => {
    const b = composeBrief(
      base({
        waiting: [review(A, 1, 'bad'), review(B, 2, 'Slow to load on my older phone lately.')],
      }),
      { ...rules, minReviewWords: 5, mutedApps: [{ appId: B, until: NOW + 1000 }] },
      NOW,
    );
    expect(b.top).toEqual([]);
    expect(b.muted).toEqual({ apps: 1, shortReviews: 1 });
    expect(b.apps.map((a) => a.appId)).toEqual([A]);
  });

  it('calls an app with no downloads quiet instead of “0 downloads, steady”', () => {
    const b = composeBrief(
      base({ sales: [{ appId: A, days: sales([0, 0, 0, 0, 0, 0, 0, 0]) }] }),
      rules,
      NOW,
    );
    expect(b.apps.find((a) => a.appId === A)).toMatchObject({
      mood: 'quiet',
      story: 'No new downloads on Saturday.',
    });
  });

  it('folds competitor news into one quiet task per app, only since the last brief', () => {
    const c = (kind: 'version' | 'rating', title: string, at = NOW - 3_600_000) => ({
      appId: A,
      competitorId: '42',
      competitorName: 'Budgetly',
      kind,
      title,
      detail: 'Dark mode',
      at,
    });
    const b = composeBrief(
      base({
        competitorChanges: [
          c('rating', 'Budgetly’s rating fell to 4.4'),
          c('version', 'Budgetly shipped 4.2'),
          c('version', 'Old news', NOW - 9 * 86_400_000),
        ],
      }),
      rules,
      NOW,
    );
    const t = b.top.find((x) => x.kind === 'competitor');
    expect(t).toMatchObject({
      title: 'Budgetly shipped 4.2',
      why: 'Also: Budgetly’s rating fell to 4.4.',
      target: { type: 'app', appId: A, tab: 'aso' },
    });
  });
});
