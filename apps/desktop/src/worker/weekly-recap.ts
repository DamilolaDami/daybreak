import {
  WeeklyRecapSchema,
  type App,
  type AppEvent,
  type AppliedChange,
  type Plan,
  type PlanSummary,
  type Review,
  type WeeklyRecap,
} from '@daybreak/contracts';
import { composeRecap, dayRange, isoDay, recapTime, salesSeries } from '@daybreak/core';
import { REPLY_STEP, revertableSteps, revertOf } from '@daybreak/agent';
import type { AuditReader, SalesRepo, SettingsRepo } from '@daybreak/db';
import { briefRules } from './daily-brief';

const LATEST = 'recap.latest';
const DAY = 86_400_000;

interface Deps {
  apps: { list(): App[] };
  reviews: { list(q: { cursor: null; limit: number }): { items: Review[] } };
  plans: { list(q: object): PlanSummary[]; get(id: string): Plan | null };
  audit: AuditReader;
  sales: SalesRepo;
  settings: SettingsRepo;
  emit(e: AppEvent): void;
  now?: () => number;
}

export function writeRecap(deps: Deps): WeeklyRecap {
  const now = deps.now?.() ?? Date.now();
  const since = now - 7 * DAY;
  const apps = deps.apps.list();
  const summaries = new Map(deps.plans.list({}).map((p) => [p.id, p]));
  const dates = dayRange(14, now);
  return composeRecap(
    {
      apps: apps.map((a) => ({ id: a.id, name: a.name })),
      reviews: deps.reviews
        .list({ cursor: null, limit: 1000 })
        .items.filter((r) => r.createdAt >= now - 14 * DAY),
      replies: deps.audit.countByApp(REPLY_STEP, since),
      applied: deps.audit.appliedPlans({ since }).flatMap((a) => {
        const p = summaries.get(a.planId);
        // Replies are counted on their own; a plan of replies isn't a "store change".
        return p && p.kind !== 'replies'
          ? [{ appId: p.appId, title: p.title, status: p.status, at: a.at }]
          : [];
      }),
      sales: apps
        .filter((a) => a.ascAppId)
        .map((a) => ({
          appId: a.id,
          days: salesSeries(dates, deps.sales.range([a.id], dates[0] ?? '', dates.at(-1) ?? '')),
        })),
    },
    now,
  );
}

export const latestRecap = (s: SettingsRepo): WeeklyRecap | null =>
  s.get(LATEST, WeeklyRecapSchema);

export function refreshRecap(deps: Deps, scheduled: boolean): WeeklyRecap {
  const recap = writeRecap(deps);
  deps.settings.set(LATEST, recap);
  deps.emit({
    type: 'recap.ready',
    headline: recap.headline,
    notify: scheduled && briefRules(deps.settings).notify,
  });
  return recap;
}

/**
 * Friday afternoon, once. If Daybreak was closed then, it catches up over the
 * weekend but not later: a Tuesday "weekly recap" would be stale news.
 */
export function recapDue(deps: Pick<Deps, 'settings' | 'now'>): boolean {
  if (!briefRules(deps.settings).weeklyRecap) return false;
  const now = deps.now?.() ?? Date.now();
  const at = recapTime(now);
  const last = latestRecap(deps.settings)?.generatedAt ?? 0;
  return now >= at && now - at < 3 * DAY && last < at;
}

/** What the user applied to one app, newest first: markers on the sales chart. */
export function appliedChanges(
  appId: string,
  days: number,
  deps: Pick<Deps, 'audit' | 'plans' | 'now'>,
): AppliedChange[] {
  const since = (deps.now?.() ?? Date.now()) - days * DAY;
  const rows = deps.audit.appliedPlans({ appId, since });
  const undone = new Set<string>();
  const out: AppliedChange[] = [];
  for (const r of rows) {
    const plan = deps.plans.get(r.planId);
    if (!plan || plan.kind === 'replies') continue;
    const of = revertOf(plan);
    if (of) undone.add(of);
    out.push({
      planId: plan.id,
      kind: plan.kind,
      title: plan.title,
      at: r.at,
      date: isoDay(r.at),
      steps: r.steps,
      undoable: plan.kind === 'listing' && !of && revertableSteps(plan).length > 0,
      revertOf: of,
    });
  }
  // Something already put back can't be undone a second time.
  return out.map((c) => (undone.has(c.planId) ? { ...c, undoable: false } : c));
}
