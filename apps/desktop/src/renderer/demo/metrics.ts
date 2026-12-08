import type { Output, RankedApp } from '@daybreak/contracts';
import { FERNLY, KILN, PACE, TIDEPOOL, apps, icon, icons } from './apps';
import { HOUR, ago, isoDay, wobble } from './time';

/** Made-up rival icons: a gradient tile and the app's first letter. */
const HUES: [string, string][] = [
  ['#7ee0a1', '#1e8a52'],
  ['#ffd36e', '#f08a24'],
  ['#9ec5ff', '#3b5bdb'],
  ['#ff9ab0', '#d6336c'],
  ['#c4b5fd', '#6d28d9'],
  ['#99e9f2', '#0c8599'],
  ['#ffc9a8', '#e8590c'],
  ['#d3f9d8', '#2b8a3e'],
];
export const rivalIcon = (name: string, i: number) => {
  const [from, to] = HUES[i % HUES.length] ?? ['#ccc', '#888'];
  return icon(
    from,
    to,
    `<text x="60" y="80" font-family="-apple-system,Helvetica,Arial" font-size="58" font-weight="700" fill="#fff" text-anchor="middle">${name.charAt(0)}</text>`,
  );
};

type Totals = Output<'sales.summary'>['totals'];
type Day = Output<'sales.summary'>['days'][number];
type AsoRow = Output<'aso.overview'>['apps'][number];

const base: Record<string, [downloads: number, dollars: number, seed: number]> = {
  [TIDEPOOL]: [128, 560, 2],
  [FERNLY]: [112, 420, 1],
  [PACE]: [74, 120, 3],
  [KILN]: [29, 45, 4],
};

export function salesSummary(appId: string, days: number): Output<'sales.summary'> {
  const [dl, usd, seed] = base[appId] ?? [40, 60, 9];
  const make = (offset: number): Day[] =>
    Array.from({ length: days }, (_, i) => {
      const n = days - i + offset;
      const lift = offset === 0 ? 1 + (i / days) * 0.25 : 1;
      const first = Math.max(0, Math.round(dl * lift * (1 + 0.22 * wobble(seed, n))));
      return {
        date: isoDay(n),
        status: 'available',
        metrics: {
          firstTimeDownloads: first,
          redownloads: Math.round(first * 0.18),
          updates: Math.round(first * 2.4),
          appRefundUnits: n % 9 === 0 ? 1 : 0,
          inAppPurchaseUnits: Math.round(first * 0.09),
          otherUnits: 0,
          proceeds: [
            {
              currency: 'USD',
              micros: Math.round(usd * lift * (1 + 0.3 * wobble(seed + 1, n))) * 1_000_000,
            },
          ],
          customerSales: [{ currency: 'USD', micros: Math.round(usd * lift * 1.3) * 1_000_000 }],
          matchedRows: 4,
          unquantifiedAdjustmentRows: 0,
          moneyTotalsComplete: true,
        },
      };
    });
  const total = (list: Day[]): Totals => {
    const sum = (f: (m: NonNullable<Day['metrics']>) => number) =>
      list.reduce((s, d) => s + (d.metrics ? f(d.metrics) : 0), 0);
    return {
      firstTimeDownloads: sum((m) => m.firstTimeDownloads),
      redownloads: sum((m) => m.redownloads),
      updates: sum((m) => m.updates),
      appRefundUnits: sum((m) => m.appRefundUnits),
      inAppPurchaseUnits: sum((m) => m.inAppPurchaseUnits),
      proceeds: [{ currency: 'USD', micros: sum((m) => m.proceeds[0]?.micros ?? 0) }],
      customerSales: [{ currency: 'USD', micros: sum((m) => m.customerSales[0]?.micros ?? 0) }],
      daysAvailable: list.length,
      moneyComplete: true,
    };
  };
  const current = make(0);
  const app = apps.find((a) => a.id === appId);
  return {
    store: 'app_store',
    stores: app?.playCredentialId ? ['app_store', 'google_play'] : ['app_store'],
    setup: 'ready',
    credentialId: 'demo-asc-key',
    days: current,
    totals: total(current),
    previous: total(make(days)),
    lastSyncedAt: ago(2 * HOUR),
    lastError: null,
  };
}

const funnel = (impressions: number, view: number, get: number) => ({
  impressions,
  pageViews: Math.round(impressions * view),
  gets: Math.round(impressions * view * get),
});

export const asoOverview: Output<'aso.overview'> = {
  apps: [
    {
      appId: FERNLY,
      name: 'Fernly',
      setup: 'ready',
      totals: funnel(48_200, 0.11, 0.42),
      previous: funnel(39_100, 0.09, 0.38),
      daysAvailable: 30,
      trackedKeywords: 8,
    },
    {
      appId: TIDEPOOL,
      name: 'Tidepool',
      setup: 'ready',
      totals: funnel(61_500, 0.08, 0.36),
      previous: funnel(60_200, 0.08, 0.37),
      daysAvailable: 30,
      trackedKeywords: 10,
    },
    {
      appId: PACE,
      name: 'Pace Notes',
      setup: 'ready',
      totals: funnel(22_800, 0.07, 0.4),
      previous: funnel(21_900, 0.07, 0.41),
      daysAvailable: 30,
      trackedKeywords: 6,
    },
    {
      appId: KILN,
      name: 'Kiln',
      setup: 'waiting',
      totals: funnel(0, 0, 0),
      previous: funnel(0, 0, 0),
      daysAvailable: 0,
      trackedKeywords: 4,
    },
  ],
  movers: [
    { appId: FERNLY, appName: 'Fernly', keyword: 'plant care', rank: 6, change: 9 },
    { appId: FERNLY, appName: 'Fernly', keyword: 'light meter', rank: 3, change: 5 },
    { appId: TIDEPOOL, appName: 'Tidepool', keyword: 'mood journal', rank: 11, change: -4 },
    { appId: PACE, appName: 'Pace Notes', keyword: 'running log', rank: 14, change: 3 },
    { appId: TIDEPOOL, appName: 'Tidepool', keyword: 'gratitude', rank: 22, change: 2 },
  ],
  sharedCompetitors: [
    {
      id: 'c1',
      name: 'Daylio Journal',
      rating: 4.8,
      ratings: 412_000,
      iconUrl: rivalIcon('Daylio Journal', 1),
      appIds: [TIDEPOOL, PACE],
      appearances: 5,
    },
    {
      id: 'c2',
      name: 'Planta',
      rating: 4.7,
      ratings: 96_000,
      iconUrl: rivalIcon('Planta', 0),
      appIds: [FERNLY, KILN],
      appearances: 3,
    },
  ],
};

export function asoFunnel(appId: string, days: 7 | 30 | 90): Output<'aso.funnel'> {
  const [fallback] = asoOverview.apps as [AsoRow, ...AsoRow[]];
  const row = asoOverview.apps.find((a) => a.appId === appId) ?? fallback;
  const list = Array.from({ length: days }, (_, i) => {
    const k = (1 + 0.2 * wobble(3, i)) / 30;
    return {
      date: isoDay(days - i),
      counts: {
        impressions: Math.round(row.totals.impressions * k),
        pageViews: Math.round(row.totals.pageViews * k),
        gets: Math.round(row.totals.gets * k),
      },
    };
  });
  const scale = (c: typeof row.totals, f: number) => ({
    impressions: Math.round(c.impressions * f),
    pageViews: Math.round(c.pageViews * f),
    gets: Math.round(c.gets * f),
  });
  const source = (name: string, share: number, conversion: number) => {
    const c = scale(row.totals, share);
    return { source: name, ...c, gets: Math.round(c.gets * conversion) };
  };
  return {
    setup: row.setup,
    days: list,
    totals: scale(row.totals, days / 30),
    previous: scale(row.previous, days / 30),
    sources: [
      // Search visitors convert best, browse least: the share that downloads differs by source.
      source('App Store search', 0.64, 1.15),
      source('App Store browse', 0.24, 0.7),
      source('Web referrer', 0.08, 0.9),
      source('App referrer', 0.04, 1.05),
    ],
    daysAvailable: days,
    lastSyncedAt: ago(3 * HOUR),
    lastError: null,
  };
}

const ranks: Record<string, [string, number, number][]> = {
  [FERNLY]: [
    ['plant care', 6, 9],
    ['light meter', 3, 5],
    ['watering reminder', 9, 1],
    ['plant identifier', 31, -2],
    ['houseplant', 12, 0],
  ],
  [TIDEPOOL]: [
    ['mood journal', 11, -4],
    ['gratitude', 22, 2],
    ['daily journal', 17, 0],
    ['mood tracker', 9, 1],
  ],
  [PACE]: [
    ['running log', 14, 3],
    ['run tracker', 41, -1],
    ['training diary', 8, 2],
  ],
  [KILN]: [
    ['pottery', 4, 1],
    ['kiln log', 1, 0],
  ],
};

// Other apps in each term's top 10. Scales vary by term so the demo shows low,
// medium and high competition.
const RIVALS: [string, number][] = [
  ['Planta', 96_000],
  ['Daylio Journal', 412_000],
  ['Greg', 41_000],
  ['Blossom', 38_000],
  ['Bloomly', 6_400],
  ['Rooted', 15_000],
  ['Verdant', 2_300],
  ['Leafy', 800],
  ['Sprout', 450],
  ['Moss', 120],
  ['Fern & Co', 300],
];
const SCALE = [1, 0.02, 0.3, 4, 0.005];

function topTen(me: string | null, name: string, rank: number, k: number, myIcon: string | null) {
  const scale = SCALE[k % SCALE.length] ?? 1;
  const others: RankedApp[] = Array.from({ length: 10 }, (_, i) => {
    const n = (i + k * 3) % RIVALS.length;
    const [rival, ratings] = RIVALS[n] ?? ['Rival', 1000];
    return {
      id: `demo-${n}`,
      name: rival,
      rating: 4.2 + ((i * 7 + k) % 8) / 10,
      ratings: Math.round(ratings * scale),
      iconUrl: rivalIcon(rival, n),
    };
  });
  if (me && rank <= 10)
    others.splice(rank - 1, 0, { id: me, name, rating: 4.7, ratings: 3_200, iconUrl: myIcon });
  return others.slice(0, 10);
}

export function asoKeywords(appId: string): Output<'aso.keywords'> {
  const app = apps.find((a) => a.id === appId);
  return {
    country: 'us',
    keywords: (ranks[appId] ?? []).map(([keyword, rank, change], k) => ({
      keyword,
      rank,
      change,
      checkedOn: isoDay(0),
      history: Array.from({ length: 30 }, (_, i) => ({
        date: isoDay(30 - i),
        rank: Math.max(
          1,
          Math.round(rank + change * 2.5 * (1 - i / 29) + rank * 0.15 * wobble(k, i)),
        ),
      })),
      top: topTen(app?.ascAppId ?? null, app?.name ?? '', rank, k, icons[appId] ?? null),
    })),
    competitors: asoOverview.sharedCompetitors.map(({ appIds: _a, ...c }) => c),
    checking: false,
    lastError: null,
  };
}
