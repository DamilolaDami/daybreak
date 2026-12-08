import { describe, expect, it } from 'vitest';
import { asoAlerts, auditListing, keywordIdeas, starterTerms } from './aso-insights';

const base = {
  name: 'EatWise: Meal Planner',
  subtitle: 'Healthy recipes and macros',
  keywords: 'meal, diet,recipes,diet,calorie,app',
  promotionalText: 'New: weekly plans',
  screenshots: [{ label: 'iPhone 6.9″', count: 4 }],
  version: 'next' as const,
  editable: true,
};

describe('listing audit', () => {
  it('finds wasted keyword characters and offers a cleaned field', () => {
    const a = auditListing(base);
    const ids = a.findings.map((f) => f.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'keywords-spaces',
        'keywords-repeat-title',
        'keywords-duplicates',
        'keywords-app',
        'shots-room',
      ]),
    );
    // "meal" and "recipes" are already in the name/subtitle; "diet" once; spaces gone.
    expect(a.cleanedKeywords).toBe('diet,calorie,app');
    expect(a.findings[0]?.severity).toBe('fix');
    expect(a.usage).toEqual({ name: 21, subtitle: 26, keywords: 35 });
  });

  it('flags a missing subtitle, keywords and screenshots', () => {
    const a = auditListing({
      ...base,
      subtitle: null,
      keywords: null,
      screenshots: [],
      promotionalText: null,
    });
    expect(a.findings.filter((f) => f.severity === 'fix').map((f) => f.id)).toEqual([
      'subtitle-missing',
      'keywords-missing',
      'shots-missing',
    ]);
    expect(a.cleanedKeywords).toBeNull();
  });

  it('says so when nothing is wasted', () => {
    const a = auditListing({
      ...base,
      name: 'EatWise: Meal Planner & Diet',
      subtitle: 'Healthy recipes, macro tracker',
      keywords:
        'calorie,counter,protein,keto,vegan,fasting,grocery,list,nutrition,weight,loss,food,log,lunch,dinner,snack',
      screenshots: [{ label: 'iPhone', count: 8 }],
    });
    expect(a.findings.map((f) => f.id)).toEqual(['all-good']);
  });
});

describe('keyword ideas', () => {
  it('suggests near misses, competitor name words and review words not already used', () => {
    const ideas = keywordIdeas({
      tracked: [
        { keyword: 'meal planner', rank: 14 },
        { keyword: 'recipes', rank: 3 },
      ],
      tops: [
        [
          { id: '1', name: 'Mealime: Meal Prep Planner', rating: 4.8, ratings: 10, iconUrl: null },
          { id: 'me', name: 'EatWise', rating: 4, ratings: 1, iconUrl: null },
        ],
        [{ id: '2', name: 'Prep & Grocery List', rating: 4.5, ratings: 5, iconUrl: null }],
      ],
      ascAppId: 'me',
      reviews: ['Love the macros view', 'macros are great', 'best macros tracker', 'great app'],
      listingText: 'EatWise Meal Planner recipes',
    });
    expect(ideas.map((i) => [i.source, i.term])).toEqual([
      ['near_miss', 'meal planner'],
      ['competitors', 'prep'],
      ['reviews', 'macros'],
    ]);
  });
});

describe('ASO alerts', () => {
  it('raises the worst drop per app and ignores small or thin changes', () => {
    const alerts = asoAlerts({
      apps: [
        { id: 'a', name: 'EatWise' },
        { id: 'b', name: 'MyLinks' },
      ],
      keywords: [
        { appId: 'a', keyword: 'meal planner', rank: 18, change: -8 },
        { appId: 'a', keyword: 'recipes', rank: 4, change: -2 },
        { appId: 'b', keyword: 'links', rank: null, change: -30 },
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
    });
    expect(alerts.map((a) => [a.appId, a.kind])).toEqual([
      ['a', 'conversion_drop'],
      ['b', 'rank_drop'],
    ]);
    expect(alerts[1]?.title).toBe('“links” fell out of search for MyLinks');
  });
});

describe('starter terms', () => {
  it('takes the brand, the descriptor, subtitle phrases and keyword terms', () => {
    const s = starterTerms({
      name: 'EatWise: Live Healthier',
      subtitle: 'Nutrition & fitness tracker',
      keywords: 'calorie,tracker,weight',
    });
    expect(s.map((x) => x.term)).toEqual([
      'eatwise',
      'live healthier',
      'nutrition',
      'fitness tracker',
      'calorie',
      'tracker',
      'weight',
    ]);
  });

  it('is offered only while few terms are tracked', () => {
    const starter = [{ term: 'eatwise', why: 'Your app’s name.' }];
    const few = keywordIdeas({
      tracked: [],
      tops: [],
      ascAppId: null,
      reviews: [],
      listingText: '',
      starter,
    });
    expect(few[0]).toMatchObject({ term: 'eatwise', source: 'starter' });
    const many = keywordIdeas({
      tracked: ['a', 'b', 'c', 'd', 'e'].map((k) => ({ keyword: k, rank: 5 })),
      tops: [],
      ascAppId: null,
      reviews: [],
      listingText: '',
      starter,
    });
    expect(many.some((i) => i.source === 'starter')).toBe(false);
  });
});
