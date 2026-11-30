import type { Output } from '@daybreak/contracts';
import { FERNLY, KILN, PACE, TIDEPOOL } from './apps';
import { reviews } from './reviews';
import { DAY, HOUR, NOW, ago, isoDay, uid, wobble } from './time';

export const REPLY_PLAN = uid(3, 1);

const trend = (seed: number, base: number, lift = 0) =>
  Array.from({ length: 14 }, (_, i) => Math.round(base + base * 0.18 * wobble(seed, i) + lift * i));

export const dailyBrief: Output<'brief.daily'> = {
  generatedAt: ago(1.5 * HOUR),
  since: ago(25 * HOUR),
  headline: 'Fernly had its best day this month, and Tidepool’s 4.2 needs a hand',
  summary: [
    { text: 'Overnight: ' },
    { text: '38 new reviews', strong: true },
    { text: ' across four apps, ' },
    { text: '412 downloads', strong: true },
    { text: ' yesterday (up 23%), and ' },
    { text: '$1,284', strong: true },
    { text: ' in proceeds. One crash is spiking in Pace Notes.' },
  ],
  top: [
    {
      id: 't1',
      kind: 'unhappy_reviews',
      title: 'Three Tidepool reviews blame the 4.2 sync',
      why: 'All since the update, all about iCloud. Replies are drafted and waiting for you.',
      action: 'Review 3 replies',
      appId: TIDEPOOL,
      target: { type: 'plan', planId: REPLY_PLAN },
      score: 92,
    },
    {
      id: 't2',
      kind: 'crash',
      title: 'HealthKit crash spiking in Pace Notes',
      why: '214 events in 24 h against a usual 9. First seen in 1.6.0 on iOS 26.',
      action: 'Open the crash',
      appId: PACE,
      target: { type: 'crashes', appId: PACE },
      score: 81,
    },
    {
      id: 't3',
      kind: 'aso',
      title: '“plant care” climbed to #6 for Fernly',
      why: 'Up 9 places this week after the subtitle change. Conversion is up too.',
      action: 'See search',
      appId: FERNLY,
      target: { type: 'app', appId: FERNLY, tab: 'aso' },
      score: 60,
    },
  ],
  more: 2,
  apps: [
    {
      appId: FERNLY,
      name: 'Fernly',
      story: 'Best day in a month: 168 downloads after the light-meter feature hit Apps We Love.',
      newReviews: 14,
      downloads: { latest: 168, average: 112, date: isoDay(1) },
      trend: trend(1, 100, 4),
      mood: 'up',
    },
    {
      appId: TIDEPOOL,
      name: 'Tidepool',
      story: 'Downloads steady, but 4.2 broke iCloud sync for some people. 4.2.1 is in review.',
      newReviews: 11,
      downloads: { latest: 131, average: 128, date: isoDay(1) },
      trend: trend(2, 128),
      mood: 'down',
    },
    {
      appId: PACE,
      name: 'Pace Notes',
      story: 'A quiet day in the store. One crash needs a look before the weekend long runs.',
      newReviews: 8,
      downloads: { latest: 79, average: 74, date: isoDay(1) },
      trend: trend(3, 74),
      mood: 'steady',
    },
    {
      appId: KILN,
      name: 'Kiln',
      story: 'Small and happy: five new five-star reviews from studio potters.',
      newReviews: 5,
      downloads: { latest: 34, average: 29, date: isoDay(1) },
      trend: trend(4, 28, 0.5),
      mood: 'quiet',
    },
  ],
  wins: [
    {
      appId: FERNLY,
      appName: 'Fernly',
      rating: 5,
      title: 'Saved my fiddle leaf fig',
      body: 'The light meter told me my window was way too dim. Moved it, and three weeks later it has new leaves.',
      author: 'plantdad_92',
    },
    {
      appId: KILN,
      appName: 'Kiln',
      rating: 5,
      title: 'Finally a firing log that gets it',
      body: 'Cone charts, ramp holds and notes per glaze. My studio switched from a paper binder.',
      author: 'claywork',
    },
  ],
  muted: { apps: 0, shortReviews: 4 },
  prepared: [{ taskId: 't1', planId: REPLY_PLAN, count: 3, status: 'draft' }],
};

export const today: Output<'brief.today'> = {
  hasApps: true,
  hasData: true,
  newLast24h: 38,
  newPrev24h: 27,
  avgRating30d: 4.6,
  avgRatingPrev30d: 4.5,
  dailyCounts: Array.from({ length: 14 }, (_, i) => Math.round(26 + 8 * wobble(5, i) + i)),
  dailyAvgRating: Array.from({ length: 14 }, (_, i) => 4.5 + 0.2 * wobble(6, i)),
  latest: reviews.slice(0, 6),
  waiting: [
    { appId: TIDEPOOL, appName: 'Tidepool', count: 3, lowRated: 3 },
    { appId: PACE, appName: 'Pace Notes', count: 3, lowRated: 2 },
    { appId: FERNLY, appName: 'Fernly', count: 3, lowRated: 0 },
  ],
};

export const recap: Output<'recap.latest'> = {
  generatedAt: ago(3 * DAY),
  since: ago(10 * DAY),
  headline: 'A strong week: downloads up 18%, and 31 replies sent.',
  highlights: [
    'Fernly’s new subtitle lifted “plant care” from #15 to #6.',
    'Tidepool 4.2 shipped with the evening prompt redesign.',
    'You replied to every one-star review within a day.',
  ],
  totals: {
    downloads: 2614,
    previousDownloads: 2215,
    reviews: 142,
    rating: 4.6,
    replies: 31,
    plansApplied: 6,
  },
  apps: [],
};

export const salesOverview: Output<'sales.overview'> = {
  configured: true,
  date: isoDay(1),
  firstTimeDownloads: 412,
  proceeds: [{ currency: 'USD', micros: 1_284_400_000 }],
  apps: [
    {
      appId: FERNLY,
      firstTimeDownloads: 168,
      proceeds: [{ currency: 'USD', micros: 512_000_000 }],
    },
    {
      appId: TIDEPOOL,
      firstTimeDownloads: 131,
      proceeds: [{ currency: 'USD', micros: 604_000_000 }],
    },
    { appId: PACE, firstTimeDownloads: 79, proceeds: [{ currency: 'USD', micros: 121_400_000 }] },
    { appId: KILN, firstTimeDownloads: 34, proceeds: [{ currency: 'USD', micros: 47_000_000 }] },
  ],
};

export const generatedAt = NOW;
