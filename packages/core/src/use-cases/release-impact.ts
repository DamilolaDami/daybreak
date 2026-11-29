import {
  ReleaseImpactSchema,
  SalesTotalsSchema,
  type ReleaseImpact,
  type ReleaseImpactInput,
  type ReleaseReviewWindow,
  type SalesDay,
  type SalesSetupSchema,
} from '@daybreak/contracts';
import type { z } from 'zod';
import { appError } from '../errors';
import { isoDay, totalSales } from './sales-summary';

const DAY = 86_400_000;
export interface ReleaseImpactSource {
  appName: string;
  setup: z.infer<typeof SalesSetupSchema>;
  days: SalesDay[];
  beforeReviews: ReleaseReviewWindow;
  afterReviews: ReleaseReviewWindow;
  lastSyncedAt: number | null;
  lastError: string | null;
}
export interface ReleaseImpactDeps {
  load(input: ReleaseImpactInput, from: string, to: string): Promise<ReleaseImpactSource>;
  now?(): number;
}
const HYPOTHESES: Record<ReleaseImpactInput['changes'][number], { detail: string; check: string }> =
  {
    pricing: {
      detail: 'You reported a pricing change around this release.',
      check:
        'Compare price and product changes with store-page conversion and purchase conversion before considering a rollback.',
    },
    screenshots: {
      detail: 'You reported new screenshots around this release.',
      check:
        'Compare store-page conversion by territory and device; these reports cannot isolate a screenshot effect.',
    },
    listing: {
      detail: 'You reported listing changes around this release.',
      check:
        'Compare search impressions, product-page views and conversion for the changed locales.',
    },
    advertising: {
      detail: 'You reported advertising changes around this release.',
      check:
        'Compare campaign spend, attributed installs and organic acquisition over the same dates.',
    },
    paywall: {
      detail: 'You reported paywall changes around this release.',
      check:
        'Compare trial starts, purchase conversion and renewals using product analytics or RevenueCat cohorts.',
    },
  };
function safeInteger(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER))
    throw appError('STORE_REJECTED', 'Saved report comparison exceeds the supported range.');
  return Number(value);
}
function delta(before: number, after: number, comparable: boolean) {
  const difference = BigInt(after) - BigInt(before);
  return {
    before,
    after,
    change: comparable ? safeInteger(difference) : null,
    percentBasisPoints:
      comparable && before > 0 ? safeInteger((difference * 10_000n) / BigInt(before)) : null,
  };
}
function totals(days: SalesDay[]) {
  const result = SalesTotalsSchema.safeParse(totalSales(days));
  if (!result.success)
    throw appError('STORE_REJECTED', 'Saved report totals exceed the supported range.');
  return result.data;
}

/** Equal whole-week windows describe changes; they do not establish causation. */
export const makeReleaseImpact =
  (deps: ReleaseImpactDeps) =>
  async (input: ReleaseImpactInput): Promise<ReleaseImpact> => {
    const now = deps.now?.() ?? Date.now();
    const release = Date.parse(`${input.releasedOn}T00:00:00Z`);
    if (input.releasedOn > isoDay(now))
      throw appError('INVALID_INPUT', 'Choose a release date on or before today.');
    const beforeDates = Array.from({ length: input.windowDays }, (_, i) =>
      isoDay(release - (input.windowDays - i) * DAY),
    );
    const afterDates = Array.from({ length: input.windowDays }, (_, i) =>
      isoDay(release + i * DAY),
    );
    const from = isoDay(release - input.windowDays * DAY);
    const to = isoDay(release + (input.windowDays - 1) * DAY);
    const source = await deps.load(input, from, to);
    const byDate = new Map(source.days.map((day) => [day.date, day]));
    const closedDay = (date: string): SalesDay =>
      date < isoDay(now)
        ? (byDate.get(date) ?? { date, status: 'missing', metrics: null })
        : { date, status: 'missing', metrics: null };
    const before = {
      from,
      to: isoDay(release - DAY),
      totals: totals(beforeDates.map(closedDay)),
      reviews: source.beforeReviews,
    };
    const after = {
      from: input.releasedOn,
      to,
      totals: totals(afterDates.map(closedDay)),
      reviews: source.afterReviews,
    };
    const complete =
      before.totals.daysAvailable === input.windowDays &&
      after.totals.daysAvailable === input.windowDays;
    const comparable = complete && source.setup === 'ready';
    const status =
      source.setup !== 'ready'
        ? 'needs_setup'
        : to >= isoDay(now)
          ? 'waiting'
          : complete
            ? 'ready'
            : 'incomplete';
    const downloads = delta(
      before.totals.firstTimeDownloads,
      after.totals.firstTimeDownloads,
      comparable,
    );
    const currencies = new Set(
      [...before.totals.proceeds, ...after.totals.proceeds].map((amount) => amount.currency),
    );
    const moneyComparable = comparable && before.totals.moneyComplete && after.totals.moneyComplete;
    const proceeds =
      input.store === 'google_play'
        ? []
        : [...currencies].sort().map((currency) => ({
            currency,
            ...delta(
              before.totals.proceeds.find((m) => m.currency === currency)?.micros ?? 0,
              after.totals.proceeds.find((m) => m.currency === currency)?.micros ?? 0,
              moneyComparable,
            ),
          }));
    const findings: string[] = [];
    const noun = input.store === 'google_play' ? 'installs' : 'first-time downloads';
    if (comparable) {
      const change = downloads.change ?? 0;
      findings.push(
        `${change === 0 ? 'No change in' : `${Math.abs(change)} ${change < 0 ? 'fewer' : 'more'}`} ${noun} in the ${input.windowDays} days starting on release day (${downloads.before} before; ${downloads.after} after).`,
      );
      if (input.store === 'app_store') {
        const updateChange = after.totals.updates - before.totals.updates;
        if (updateChange !== 0)
          findings.push(
            `Updates ${updateChange < 0 ? 'fell' : 'rose'} by ${Math.abs(updateChange)}. Updates are existing users updating, not new downloads.`,
          );
      }
    } else
      findings.push(
        `Comparison is pending: ${before.totals.daysAvailable}/${input.windowDays} before reports and ${after.totals.daysAvailable}/${input.windowDays} after reports are available. Missing reports are not zero.`,
      );
    const limitations = [
      'The release date and simultaneous changes are supplied by you, not verified release history.',
      'The after period includes release day. Phased rollout and reporting delays can blur the effect.',
      'Whole-week periods align weekdays. Dates follow store daily reports; review windows use UTC dates.',
      'Before/after differences show association, not proof the release caused a change.',
      'A zero or negative baseline has no meaningful percentage change.',
      'Store impressions, page conversion, campaign attribution and crash data are not included.',
      'Review counts cover synced reviews only, may include older app versions, and do not measure all ratings or all users.',
      'Other releases or unrecorded changes in either period can confound this comparison.',
      'Automatic report sync backfills 90 days. Older dates may have no saved daily reports.',
    ];
    if (!comparable)
      limitations.push(
        'Deltas and percentages are withheld until both periods have all their daily reports.',
      );
    if (comparable && downloads.before < 100)
      limitations.push(
        'The baseline has fewer than 100 downloads or installs. Small counts can produce large percentage changes; no statistical significance is claimed.',
      );
    if (!before.totals.moneyComplete || !after.totals.moneyComplete)
      limitations.push(
        'Some monetary adjustments cannot be valued. Proceeds are partial and their comparison is withheld.',
      );
    if (input.store === 'google_play')
      limitations.push(
        'Google Play supplies install reports here; revenue, updates and refund comparisons are unavailable.',
      );
    else
      limitations.push(
        'Developer proceeds are estimates, not payouts. Currencies are kept separate.',
      );
    return ReleaseImpactSchema.parse({
      input,
      appName: source.appName,
      setup: source.setup,
      status,
      before,
      after,
      downloads,
      updates:
        input.store === 'app_store'
          ? delta(before.totals.updates, after.totals.updates, comparable)
          : null,
      refunds:
        input.store === 'app_store'
          ? delta(before.totals.appRefundUnits, after.totals.appRefundUnits, comparable)
          : null,
      proceeds,
      findings,
      limitations,
      hypotheses: [...new Set(input.changes)].map((factor) => ({ factor, ...HYPOTHESES[factor] })),
      days: [
        ...beforeDates.map((date) => ({ date, period: 'before' as const })),
        ...afterDates.map((date) => ({ date, period: 'after' as const })),
      ].map(({ date, period }) => {
        const day = closedDay(date);
        return {
          date,
          period,
          downloads: day.status === 'available' ? (day.metrics?.firstTimeDownloads ?? 0) : null,
          pending: date >= isoDay(now),
        };
      }),
      lastSyncedAt: source.lastSyncedAt,
      lastError: source.lastError,
      analyzedAt: now,
    });
  };
