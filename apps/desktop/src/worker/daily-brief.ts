import {
  BriefRulesSchema,
  DailyBriefSchema,
  type App,
  type AppEvent,
  type BriefRules,
  type CrashIssue,
  type DailyBrief,
  type PlanSummary,
  type Review,
  type StoreRejection,
  type AsoAlert,
  type CompetitorChange,
} from '@daybreak/contracts';
import { composeBrief, dayRange, salesSeries, type StoredCredential } from '@daybreak/core';
import type { SalesRepo, SettingsRepo } from '@daybreak/db';
import { vendorOf } from './sales-sync';

const LATEST = 'brief.latest';
const RULES = 'brief.rules';
const DAY = 86_400_000;

interface Deps {
  apps: { list(): App[] };
  reviews: {
    list(q: { status?: 'new'; cursor: null; limit: number }): { items: Review[] };
  };
  plans: { list(q: object): PlanSummary[] };
  sales: SalesRepo;
  credentials: { get(id: string): StoredCredential | null };
  settings: SettingsRepo;
  /** Optional so older callers (and tests) can leave crashes out. */
  crashes?: { unresolved(appIds: string[]): CrashIssue[] };
  /** App Store versions sitting in a rejected state (from the status watcher). */
  rejections?: () => StoreRejection[];
  /** Search terms that fell or conversion that dropped (Search & ASO). */
  asoAlerts?: () => AsoAlert[];
  /** Changes on competitors' listings (competitor watch). */
  competitorChanges?: () => CompetitorChange[];
  emit(e: AppEvent): void;
  now?: () => number;
}

export const briefRules = (s: SettingsRepo): BriefRules =>
  s.get(RULES, BriefRulesSchema) ?? BriefRulesSchema.parse({});

export function setBriefRules(s: SettingsRepo, patch: Partial<BriefRules>): BriefRules {
  const next = BriefRulesSchema.parse({
    ...briefRules(s),
    ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
  });
  s.set(RULES, next);
  return next;
}

/** Today's brief time in local time, as epoch ms. */
export function briefTime(now: number, hour: number) {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}

/** Gather the facts and write the brief. Facts only; nothing leaves the machine. */
export function writeBrief(deps: Deps): DailyBrief {
  const now = deps.now?.() ?? Date.now();
  const previous = deps.settings.get(LATEST, DailyBriefSchema);
  // Cover the gap since the last brief, but never less than a day or more than a week.
  const since = Math.max(now - 7 * DAY, Math.min(now - DAY, previous?.generatedAt ?? now - DAY));
  const apps = deps.apps.list();
  const latest = deps.reviews.list({ cursor: null, limit: 300 }).items;
  const waiting = deps.reviews.list({ status: 'new', cursor: null, limit: 300 }).items;
  const dates = dayRange(15, now);
  const sales = apps
    .filter((a) => a.ascAppId)
    .map((a) => ({
      appId: a.id,
      days: salesSeries(dates, deps.sales.range([a.id], dates[0] ?? '', dates.at(-1) ?? '')),
    }));
  const needsVendor = apps.some(
    (a) => a.ascAppId && a.ascCredentialId && !vendorOf(deps.credentials.get(a.ascCredentialId)),
  );
  return composeBrief(
    {
      apps: apps.map((a) => ({ id: a.id, name: a.name })),
      recent: latest.filter((r) => r.createdAt >= since),
      waiting,
      plans: deps.plans.list({}),
      sales,
      crashes: (deps.crashes?.unresolved(apps.map((a) => a.id)) ?? []).filter(
        (c) => c.signal !== 'steady',
      ),
      rejections: deps.rejections?.() ?? [],
      asoAlerts: deps.asoAlerts?.() ?? [],
      competitorChanges: deps.competitorChanges?.() ?? [],
      setup: needsVendor
        ? [
            {
              appId: null,
              title: 'Turn on sales in your brief',
              why: 'Add your Apple vendor number once, and every brief includes downloads and proceeds.',
            },
          ]
        : [],
      since,
    },
    briefRules(deps.settings),
    now,
  );
}

/** The latest brief, writing one first if there isn't one yet. */
export function latestBrief(deps: Deps): DailyBrief {
  return deps.settings.get(LATEST, DailyBriefSchema) ?? refreshBrief(deps, false);
}

/** Write a fresh brief now and store it; announce it when it's the scheduled one. */
export function refreshBrief(deps: Deps, scheduled: boolean): DailyBrief {
  const brief = writeBrief(deps);
  deps.settings.set(LATEST, brief);
  const needs = brief.top.filter((t) => t.kind !== 'setup').length + brief.more;
  deps.emit({
    type: 'brief.ready',
    headline: brief.headline,
    needs,
    notify: scheduled && briefRules(deps.settings).notify,
  });
  return brief;
}

/** Called by the worker's schedule loop: write the day's brief once its hour has passed. */
export function briefDue(deps: Deps): boolean {
  const now = deps.now?.() ?? Date.now();
  const at = briefTime(now, briefRules(deps.settings).hour);
  const last = deps.settings.get(LATEST, DailyBriefSchema)?.generatedAt ?? 0;
  return now >= at && last < at;
}
