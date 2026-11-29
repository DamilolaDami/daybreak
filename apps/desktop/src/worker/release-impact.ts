import {
  ReleaseImpactInputSchema,
  SalesMetricsSchema,
  type ReleaseImpactInput,
  type SalesStore,
} from '@daybreak/contracts';
import {
  appError,
  dayRange,
  makeReleaseImpact,
  releasesFromReports,
  salesSeries,
} from '@daybreak/core';
import type { createReleaseImpactRepo } from '@daybreak/db';
import { salesSummary } from './sales-sync';

export function makeReadReleaseImpact(
  deps: Parameters<typeof salesSummary>[2] & {
    reviewImpact: Pick<ReturnType<typeof createReleaseImpactRepo>, 'reviewWindow'>;
  },
) {
  const analyze = makeReleaseImpact({
    now: deps.now,
    load: async (input: ReleaseImpactInput, from, to) => {
      const app = deps.apps.get(input.appId);
      if (!app) throw appError('NOT_FOUND', 'This app was removed from Daybreak.');
      const summary = salesSummary(input.appId, 7, deps, input.store);
      const start = Date.parse(`${from}T00:00:00Z`);
      const release = Date.parse(`${input.releasedOn}T00:00:00Z`);
      const end = Math.min(Date.parse(`${to}T00:00:00Z`) + 86_400_000, deps.now?.() ?? Date.now());
      const dates = Array.from({ length: input.windowDays * 2 }, (_, i) =>
        new Date(start + i * 86_400_000).toISOString().slice(0, 10),
      );
      return {
        appName: app.name,
        setup: summary.setup,
        days: salesSeries(dates, deps.sales.range([input.appId], from, to, input.store)),
        beforeReviews: deps.reviewImpact.reviewWindow(input.appId, input.store, start, release),
        afterReviews: deps.reviewImpact.reviewWindow(input.appId, input.store, release, end),
        lastSyncedAt: summary.lastSyncedAt,
        lastError: summary.lastError,
      };
    },
  });
  return (raw: unknown) => analyze(ReleaseImpactInputSchema.parse(raw));
}

/**
 * Versions with a release day: from saved daily reports when they carry
 * versions (App Store), else from the first synced review on each version.
 */
export function releaseCandidates(
  q: { appId: string; store: SalesStore },
  deps: {
    sales: Parameters<typeof salesSummary>[2]['sales'];
    reviewImpact: Pick<ReturnType<typeof createReleaseImpactRepo>, 'versionsSeen'>;
    now?: () => number;
  },
) {
  const dates = dayRange(90, deps.now?.() ?? Date.now());
  const days = deps.sales
    .range([q.appId], dates[0] ?? '', dates.at(-1) ?? '', q.store)
    .flatMap((row) => {
      const metrics = SalesMetricsSchema.safeParse(row.raw);
      return row.status === 'available' && metrics.success && metrics.data.versions
        ? [{ date: row.date, versions: metrics.data.versions }]
        : [];
    });
  const fromReports = releasesFromReports(days);
  return fromReports.length > 0 ? fromReports : deps.reviewImpact.versionsSeen(q.appId, q.store);
}
