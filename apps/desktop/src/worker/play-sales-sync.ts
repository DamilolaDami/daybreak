import type { App, SalesMetrics } from '@daybreak/contracts';
import { appError, dayRange, type StoredCredential } from '@daybreak/core';
import {
  createPlayReportsReader,
  parseServiceAccount,
  type PlayInstallDay,
} from '@daybreak/connector-google-play';
import type { SalesRepo } from '@daybreak/db';
import type { WorkerRequests } from '../shared/worker-protocol';

export const bucketOf = (c: StoredCredential | null) =>
  c?.kind === 'play' && c.meta.reportsBucket ? c.meta.reportsBucket : null;

/**
 * Play's installs report in the shape the Sales tab reads. Play counts first
 * installs per user; it has no redownload or money columns, so those stay 0
 * and the screen says so instead of inventing them.
 */
export const playMetrics = (d: PlayInstallDay): SalesMetrics => ({
  firstTimeDownloads: Math.max(0, d.userInstalls),
  redownloads: 0,
  updates: Math.max(0, d.updates),
  appRefundUnits: 0,
  inAppPurchaseUnits: 0,
  otherUnits: 0,
  proceeds: [],
  customerSales: [],
  matchedRows: 1,
  unquantifiedAdjustmentRows: 0,
  moneyTotalsComplete: true,
});

/**
 * One CSV per app per month. Months that are complete in the database are
 * skipped; the current and previous month are always re-read because Play
 * fills them in a few days late.
 */
export async function syncPlaySales(
  credentialId: string,
  cred: StoredCredential | null,
  deps: {
    apps: { list(): App[] };
    sales: SalesRepo;
    secret(credentialId: string): Promise<WorkerRequests['secret.forCredential']['result']>;
  },
  now: number,
  days: number,
): Promise<number> {
  const bucket = bucketOf(cred);
  const linked = deps.apps
    .list()
    .filter((a) => a.playCredentialId === credentialId && a.packageName);
  if (!bucket || linked.length === 0) return 0;

  const s = await deps.secret(credentialId);
  if (s.kind !== 'play')
    throw appError('NOT_FOUND', 'The Google Play key is incomplete. Add it again.');
  const reader = createPlayReportsReader(parseServiceAccount(s.secret), bucket);

  const dates = dayRange(days, now);
  const months = [...new Set(dates.map((d) => d.slice(0, 7)))].reverse();
  const recent = new Set(months.slice(0, 2));
  let fetched = 0;
  for (const app of linked) {
    const pkg = app.packageName ?? '';
    const have = new Set(
      deps.sales
        .range([app.id], dates[0] ?? '', dates.at(-1) ?? '', 'google_play')
        .filter((r) => r.status === 'available')
        .map((r) => r.date),
    );
    for (const month of months) {
      const inRange = dates.filter((d) => d.startsWith(month));
      if (!recent.has(month) && inRange.every((d) => have.has(d))) continue;
      const rows = await reader.installs(pkg, month);
      fetched++;
      if (!rows) continue;
      for (const d of rows) {
        if (!inRange.includes(d.date)) continue;
        deps.sales.upsert({
          appId: app.id,
          store: 'google_play',
          date: d.date,
          status: 'available',
          raw: playMetrics(d),
          fetchedAt: now,
        });
      }
    }
  }
  return fetched;
}
