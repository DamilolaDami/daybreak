import { z } from 'zod';
import type { AsoAlert, AsoOverview, KeywordIdea, Review } from '@daybreak/contracts';
import { asoAlerts, dayRange, isoDay, keywordIdeas, rankMove } from '@daybreak/core';
import { readFunnel, readKeywords, trackedKeywords, type AsoDeps } from './aso-sync';
import { competitorChanges } from './competitor-watch';

type Deps = Pick<AsoDeps, 'apps' | 'aso' | 'settings' | 'now'>;

export const IdeasInputSchema = z.object({
  appId: z.string().uuid(),
  /** Name, subtitle and keywords as they are now, so ideas skip what's already there. */
  listingText: z.string().max(2_000),
  /** First terms to suggest, worked out from the listing in main. */
  starter: z
    .array(z.object({ term: z.string().max(60), why: z.string().max(200) }))
    .max(12)
    .default([]),
});

/** Every app's funnel and keyword movement, for the sidebar view. */
export function asoOverview(deps: Deps): AsoOverview {
  const apps = deps.apps.list();
  const movers: AsoOverview['movers'] = [];
  const shared = new Map<string, AsoOverview['sharedCompetitors'][number]>();
  const rows = apps.map((a) => {
    const f = readFunnel(a.id, 30, deps);
    const k = readKeywords(a.id, false, deps);
    for (const kw of k.keywords)
      if (kw.change)
        movers.push({
          appId: a.id,
          appName: a.name,
          keyword: kw.keyword,
          rank: kw.rank,
          change: kw.change,
        });
    for (const c of k.competitors) {
      // Never count one of your own apps as a competitor.
      if (apps.some((x) => x.ascAppId === c.id)) continue;
      const s = shared.get(c.id);
      shared.set(c.id, {
        id: c.id,
        name: c.name,
        rating: c.rating,
        ratings: c.ratings,
        iconUrl: c.iconUrl ?? s?.iconUrl ?? null,
        appIds: [...new Set([...(s?.appIds ?? []), a.id])],
        appearances: (s?.appearances ?? 0) + c.appearances,
      });
    }
    return {
      appId: a.id,
      name: a.name,
      setup: f.setup,
      totals: f.totals,
      previous: f.previous,
      daysAvailable: f.daysAvailable,
      trackedKeywords: k.keywords.length,
    };
  });
  return {
    apps: rows,
    movers: movers.sort((x, y) => Math.abs(y.change) - Math.abs(x.change)).slice(0, 12),
    sharedCompetitors: [...shared.values()]
      .filter((c) => c.appIds.length > 1)
      .sort((x, y) => y.appIds.length - x.appIds.length || y.appearances - x.appearances)
      .slice(0, 8),
  };
}

export function ideasFor(
  raw: unknown,
  deps: Deps & {
    reviews: { list(q: { appId: string; cursor: null; limit: number }): { items: Review[] } };
  },
): KeywordIdea[] {
  const { appId, listingText, starter } = IdeasInputSchema.parse(raw);
  const app = deps.apps.get(appId);
  const k = readKeywords(appId, false, deps);
  return keywordIdeas({
    tracked: k.keywords.map((x) => ({ keyword: x.keyword, rank: x.rank })),
    tops: k.keywords.map((x) => x.top),
    ascAppId: app?.ascAppId ?? null,
    reviews: deps.reviews
      .list({ appId, cursor: null, limit: 300 })
      .items.map((r) => `${r.title ?? ''} ${r.body}`),
    listingText,
    starter,
  });
}

/** Rank drops and conversion drops for the brief, at most one per app. */
export function briefAsoAlerts(deps: Deps): AsoAlert[] {
  const apps = deps.apps.list();
  const now = deps.now?.() ?? Date.now();
  const days = dayRange(14, now);
  const week = new Set(days.slice(7));
  const moves: Parameters<typeof asoAlerts>[0]['moves'] = [];
  const conversion: Parameters<typeof asoAlerts>[0]['conversion'] = [];
  for (const a of apps) {
    const tracked = trackedKeywords(deps.settings, a.id);
    if (tracked.keywords.length) {
      const rows = deps.aso
        .ranks(a.id, isoDay(now - 10 * 86_400_000))
        .filter((r) => r.country === tracked.country);
      for (const k of tracked.keywords)
        moves.push({ appId: a.id, ...rankMove(rows, k, a.ascAppId) });
    }
    const by = new Map<string, (typeof conversion)[number]>();
    for (const r of deps.aso.funnel(a.id, days[0] ?? '', days.at(-1) ?? '')) {
      const c = by.get(r.source) ?? {
        appId: a.id,
        source: r.source,
        pageViews: 0,
        gets: 0,
        prevPageViews: 0,
        prevGets: 0,
      };
      if (week.has(r.date)) {
        c.pageViews += r.pageViews;
        c.gets += r.gets;
      } else {
        c.prevPageViews += r.pageViews;
        c.prevGets += r.gets;
      }
      by.set(r.source, c);
    }
    conversion.push(...by.values());
  }
  return asoAlerts({
    apps: apps.map((a) => ({ id: a.id, name: a.name })),
    moves,
    conversion,
    rivalChanges: competitorChanges(deps),
    now,
  });
}
