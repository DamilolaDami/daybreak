import type {
  AppliedChange,
  AsoFunnel,
  AsoImpact,
  ChangeImpact,
  ImpactMetric,
  ImpactVerdict,
} from '@daybreak/contracts';
import type { FunnelRowIn, RankRowIn } from './aso';

/** Plans that change what people see in search or on the product page. */
export const ASO_PLAN_KINDS = new Set([
  'listing',
  'localization',
  'screenshots',
  'app-info',
  'release',
  'ship',
  'store-pages',
]);

/** Days compared on each side of a change. */
export const IMPACT_WINDOW = 14;
/** Fewer days of reports than this after a change is too early to call. */
const MIN_AFTER = 7;
/** Moves smaller than this (either way) read as flat: daily numbers are noisy. */
const FLAT = 0.1;
/** A keyword has to move at least this many places to count as up or down. */
const RANK_STEP = 2;
const MAX_CHANGES = 8;

const NOTES: Record<string, string> = {
  listing:
    'Name, subtitle and keywords only change when a version goes live; promotional text changes at once.',
  localization: 'Translated text only shows once a version with it goes live.',
  release: 'Counted from the day you applied it; App Review usually takes a day or two.',
  ship: 'Counted from the day you applied it; App Review usually takes a day or two.',
  screenshots: 'New screenshots show once the version they belong to is live.',
  'store-pages':
    'Applied test treatments change your page at once; events and custom product pages wait for App Review.',
};

/**
 * For each recent change to an app's listing or release, the App Store funnel
 * and tracked keyword ranks in the two weeks before vs the days since. This is
 * a before/after reading, not proof of cause, so it calls small moves flat and
 * says when another change overlaps.
 */
export function changeImpact(input: {
  changes: AppliedChange[];
  funnel: FunnelRowIn[];
  ranks: RankRowIn[];
  country: string;
  keywords: string[];
  setup: AsoFunnel['setup'];
  /** Today (UTC day). Analytics lag, so "after" ends at the latest report. */
  today: string;
}): AsoImpact {
  const byDay = new Map<string, { impressions: number; pageViews: number; gets: number }>();
  for (const r of input.funnel) {
    const d = byDay.get(r.date) ?? { impressions: 0, pageViews: 0, gets: 0 };
    byDay.set(r.date, {
      impressions: d.impressions + r.impressions,
      pageViews: d.pageViews + r.pageViews,
      gets: d.gets + r.gets,
    });
  }
  const relevant = input.changes
    .filter((c) => ASO_PLAN_KINDS.has(c.kind) && !c.revertOf)
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_CHANGES);
  const dates = relevant.map((c) => c.date);
  return {
    setup: input.setup,
    changes: relevant.map((c, i) => {
      // `relevant` is newest first, so the change just after this one is at i - 1.
      const next = i > 0 ? dates[i - 1] : undefined;
      const afterEnd = minDay(shiftDay(c.date, IMPACT_WINDOW), input.today);
      const overlaps = next !== undefined && next > c.date && next <= afterEnd;
      return impactOf(c, byDay, input, afterEnd, overlaps);
    }),
  };
}

function impactOf(
  c: AppliedChange,
  byDay: Map<string, { impressions: number; pageViews: number; gets: number }>,
  input: { ranks: RankRowIn[]; country: string; keywords: string[]; setup: AsoFunnel['setup'] },
  afterEnd: string,
  overlaps: boolean,
): ChangeImpact {
  // The day it was applied belongs to neither side.
  const before = window(byDay, shiftDay(c.date, -IMPACT_WINDOW), shiftDay(c.date, -1));
  const after = window(byDay, shiftDay(c.date, 1), afterEnd);
  const metrics: ImpactMetric[] = [
    metric('impressions', perDay(before, 'impressions'), perDay(after, 'impressions')),
    metric(
      'pageViewRate',
      rate(before, 'pageViews', 'impressions'),
      rate(after, 'pageViews', 'impressions'),
    ),
    metric('conversion', rate(before, 'gets', 'pageViews'), rate(after, 'gets', 'pageViews')),
    metric('gets', perDay(before, 'gets'), perDay(after, 'gets')),
  ];
  return {
    planId: c.planId,
    kind: c.kind,
    title: c.title,
    at: c.at,
    date: c.date,
    verdict: verdict(before.days, after.days, metrics),
    daysBefore: before.days,
    daysAfter: after.days,
    metrics,
    ranks: rankMoves(c.date, input),
    overlaps,
    note: NOTES[c.kind] ?? null,
  };
}

interface Window {
  days: number;
  impressions: number;
  pageViews: number;
  gets: number;
}

function window(
  byDay: Map<string, { impressions: number; pageViews: number; gets: number }>,
  from: string,
  to: string,
): Window {
  const w: Window = { days: 0, impressions: 0, pageViews: 0, gets: 0 };
  for (const [date, d] of byDay) {
    if (date < from || date > to) continue;
    w.days += 1;
    w.impressions += d.impressions;
    w.pageViews += d.pageViews;
    w.gets += d.gets;
  }
  return w;
}

const perDay = (w: Window, k: 'impressions' | 'gets') => (w.days ? w[k] / w.days : null);
const rate = (w: Window, top: 'pageViews' | 'gets', bottom: 'impressions' | 'pageViews') =>
  w.days && w[bottom] > 0 ? w[top] / w[bottom] : null;

function metric(
  key: ImpactMetric['key'],
  before: number | null,
  after: number | null,
): ImpactMetric {
  const change = before !== null && after !== null && before > 0 ? (after - before) / before : null;
  return { key, before, after, change };
}

/** Downloads decide it; if Get taps can't be compared, conversion does. */
function verdict(daysBefore: number, daysAfter: number, metrics: ImpactMetric[]): ImpactVerdict {
  if (daysBefore === 0 && daysAfter === 0) return 'no_data';
  if (daysAfter < MIN_AFTER) return 'too_early';
  const lead =
    metrics.find((m) => m.key === 'gets' && m.change !== null) ??
    metrics.find((m) => m.key === 'conversion' && m.change !== null);
  if (!lead || lead.change === null) return 'no_data';
  if (lead.change >= FLAT) return 'better';
  if (lead.change <= -FLAT) return 'worse';
  return 'flat';
}

/** The latest check in the week before the change vs the latest check since. */
function rankMoves(
  date: string,
  input: { ranks: RankRowIn[]; country: string; keywords: string[] },
): ChangeImpact['ranks'] {
  if (!input.keywords.length) return null;
  const from = shiftDay(date, -7);
  const moves: { keyword: string; before: number | null; after: number | null; gain: number }[] =
    [];
  for (const keyword of input.keywords) {
    const rows = input.ranks
      .filter((r) => r.keyword === keyword && r.country === input.country)
      .sort((a, b) => a.date.localeCompare(b.date));
    const prior = rows.filter((r) => r.date >= from && r.date < date).at(-1);
    const latest = rows.filter((r) => r.date > date).at(-1);
    if (!prior || !latest) continue;
    // Off the chart counts as 201, so entering the top 200 is a gain.
    const gain = (prior.rank ?? 201) - (latest.rank ?? 201);
    moves.push({ keyword, before: prior.rank, after: latest.rank, gain });
  }
  if (!moves.length) return null;
  const up = moves.filter((m) => m.gain >= RANK_STEP);
  const down = moves.filter((m) => m.gain <= -RANK_STEP);
  return {
    improved: up.length,
    worse: down.length,
    same: moves.length - up.length - down.length,
    movers: [...up, ...down]
      .sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain))
      .slice(0, 3)
      .map(({ keyword, before, after }) => ({ keyword, before, after })),
  };
}

const minDay = (a: string, b: string) => (a < b ? a : b);

function shiftDay(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
