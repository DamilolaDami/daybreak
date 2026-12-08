import type { Input, Output } from '@daybreak/contracts';
import { FERNLY } from './apps';
import { DAY, ago, isoDay, uid } from './time';

type Impact = Output<'aso.impact'>['changes'][number];

const metric = (key: Impact['metrics'][number]['key'], before: number, after: number) => ({
  key,
  before,
  after,
  change: (after - before) / before,
});

/** Fernly: a keyword edit that's working, new screenshots too new to judge, a flat release. */
export function asoImpact(
  appId: string,
  listing: { planId: string; title: string } | undefined,
): Output<'aso.impact'> {
  if (appId !== FERNLY) return { setup: 'ready', changes: [] };
  return {
    setup: 'ready',
    changes: [
      {
        planId: uid(7, 1),
        kind: 'screenshots',
        title: 'Reorder iPhone screenshots (English)',
        at: ago(3 * DAY),
        date: isoDay(3),
        verdict: 'too_early',
        daysBefore: 14,
        daysAfter: 1,
        metrics: [
          metric('impressions', 1480, 1512),
          metric('pageViewRate', 0.118, 0.131),
          metric('conversion', 0.27, 0.3),
          metric('gets', 47, 59),
        ],
        ranks: null,
        overlaps: false,
        note: 'New screenshots show once the version they belong to is live.',
      },
      {
        planId: listing?.planId ?? uid(7, 3),
        kind: 'listing',
        title: listing?.title ?? 'Update the keyword field and subtitle',
        at: ago(8 * DAY),
        date: isoDay(8),
        verdict: 'better',
        daysBefore: 14,
        daysAfter: 7,
        metrics: [
          metric('impressions', 1210, 1465),
          metric('pageViewRate', 0.112, 0.119),
          metric('conversion', 0.26, 0.27),
          metric('gets', 35, 47),
        ],
        ranks: {
          improved: 3,
          worse: 1,
          same: 1,
          movers: [
            { keyword: 'watering reminder', before: 24, after: 9 },
            { keyword: 'plant care', before: 13, after: 6 },
            { keyword: 'plant identifier', before: 27, after: 31 },
          ],
        },
        overlaps: true,
        note: 'Name, subtitle and keywords only change when a version goes live; promotional text changes at once.',
      },
      {
        planId: uid(7, 2),
        kind: 'release',
        title: 'Release 3.4 to the App Store',
        at: ago(41 * DAY),
        date: isoDay(41),
        verdict: 'flat',
        daysBefore: 14,
        daysAfter: 14,
        metrics: [
          metric('impressions', 1190, 1222),
          metric('pageViewRate', 0.11, 0.108),
          metric('conversion', 0.262, 0.266),
          metric('gets', 34, 35),
        ],
        ranks: { improved: 0, worse: 0, same: 5, movers: [] },
        overlaps: false,
        note: 'Counted from the day you applied it; App Review usually takes a day or two.',
      },
    ],
  };
}

/** Apple Ads popularity for the demo's tracked terms (null = below Apple's top 500). */
const POPULARITY: Record<string, [popularity: number, score: number, rank: number, genre: string]> =
  {
    'plant care': [4, 71, 9, 'LIFESTYLE'],
    'light meter': [3, 48, 41, 'PHOTO_VIDEO'],
    'watering reminder': [2, 33, 180, 'LIFESTYLE'],
    'plant identifier': [5, 86, 3, 'EDUCATION'],
    houseplant: [3, 52, 66, 'LIFESTYLE'],
    'mood journal': [3, 55, 38, 'HEALTH_FITNESS'],
    gratitude: [2, 30, 210, 'HEALTH_FITNESS'],
    'mood tracker': [4, 68, 14, 'HEALTH_FITNESS'],
    'running log': [2, 28, 240, 'HEALTH_FITNESS'],
    'run tracker': [4, 74, 11, 'HEALTH_FITNESS'],
    pottery: [2, 25, 300, 'LIFESTYLE'],
  };

export function asoPopularity(i: Input<'aso.popularity'>): Output<'aso.popularity'> {
  return {
    connected: true,
    country: i.country,
    week: isoDay(1),
    terms: i.terms.map((term) => {
      const p = POPULARITY[term];
      return p
        ? { term, popularity: p[0], score: p[1], rankInGenre: p[2], genre: p[3] }
        : { term, popularity: null, score: null, rankInGenre: null, genre: null };
    }),
    error: null,
  };
}
