import { recordSyncHealth } from './sync-health';
import type { ErrorCode } from '@daybreak/contracts';
import type { App, AppEvent, SalesOverview, SalesStore, SalesSummary } from '@daybreak/contracts';
import {
  appError,
  dayRange,
  datesToFetch,
  salesSeries,
  toAppError,
  totalSales,
  type StoredCredential,
} from '@daybreak/core';
import { createAscClient, summarizeSalesReport } from '@daybreak/connector-app-store-connect';
import type { SalesRepo, SettingsRepo } from '@daybreak/db';
import { z } from 'zod';
import type { WorkerRequests } from '../shared/worker-protocol';
import { bucketOf, syncPlaySales } from './play-sales-sync';

export const SALES_JOB = 'sales.sync';
export const salesKey = (credentialId: string) => `sales.sync:${credentialId}`;
/** How far back a first sync reaches; Apple keeps daily reports for about a year. */
const BACKFILL_DAYS = 90;

const StatusSchema = z.object({ at: z.number(), error: z.string().nullable() });
const statusKey = (credentialId: string) => `sales.status.${credentialId}`;

export const vendorOf = (c: StoredCredential | null) =>
  c?.kind === 'asc' && c.meta.vendorNumber ? c.meta.vendorNumber : null;

interface Deps {
  apps: { list(): App[]; get(id: string): App | null };
  credentials: { get(id: string): StoredCredential | null };
  sales: SalesRepo;
  settings: SettingsRepo;
  secret(credentialId: string): Promise<WorkerRequests['secret.forCredential']['result']>;
  emit(e: AppEvent): void;
  now?: () => number;
}

/**
 * Fetch the daily reports this key is missing and store each linked app's
 * slice. One vendor-wide report per day covers every app on the key; rows
 * for other apps are dropped by the parser before anything is stored.
 */
export async function syncSales(credentialId: string, deps: Deps) {
  const now = deps.now?.() ?? Date.now();
  const cred = deps.credentials.get(credentialId);
  if (cred?.kind === 'play') {
    if (!bucketOf(cred)) return;
    deps.emit({ type: 'sales.syncing', credentialId });
    let fetched = 0;
    let error: string | null = null;
    let healthCode: ErrorCode | null = null;
    try {
      fetched = await syncPlaySales(credentialId, cred, deps, now, BACKFILL_DAYS);
    } catch (err) {
      healthCode = toAppError(err).code;
      error = toAppError(err).message;
    }
    deps.settings.set(statusKey(credentialId), { at: now, error });
    recordSyncHealth(deps.settings, 'sales', credentialId, healthCode, now);
    deps.emit({ type: 'sales.synced', credentialId, fetched, failed: error !== null });
    return;
  }
  const vendorNumber = vendorOf(cred);
  const linked = deps.apps.list().filter((a) => a.ascCredentialId === credentialId && a.ascAppId);
  if (!vendorNumber || linked.length === 0) return;

  deps.emit({ type: 'sales.syncing', credentialId });
  let fetched = 0;
  let error: string | null = null;
  let healthCode: ErrorCode | null = null;
  try {
    const s = await deps.secret(credentialId);
    const { issuerId, keyId } = s.meta;
    if (s.kind !== 'asc' || !issuerId || !keyId)
      throw appError('NOT_FOUND', 'The App Store key is incomplete. Add it again.');
    const client = createAscClient(
      { issuerId, keyId, privateKey: s.secret },
      { priority: 'background' },
    );
    const skus = new Map((await client.listApps()).map((a) => [a.id, a.sku]));
    const apps = linked.flatMap((a) => {
      const sku = a.ascAppId ? skus.get(a.ascAppId) : undefined;
      return a.ascAppId && sku ? [{ id: a.id, appleId: a.ascAppId, sku }] : [];
    });
    if (apps.length === 0)
      throw appError(
        'FORBIDDEN',
        'This key can’t see the linked apps’ SKUs. Check its app access.',
      );

    const dates = dayRange(BACKFILL_DAYS, now);
    // A date is done only when every linked app has it.
    const seen = new Map<string, { status: 'available' | 'unavailable'; fetchedAt: number }>();
    const rows = deps.sales.range(
      apps.map((a) => a.id),
      dates[0] ?? '',
      dates.at(-1) ?? '',
    );
    for (const d of dates) {
      const forDay = rows.filter((r) => r.date === d);
      if (forDay.length < apps.length) continue;
      // Saved before per-version units were kept: fetch once more to learn release days.
      if (forDay.some((r) => r.status === 'available' && !hasVersions(r.raw))) continue;
      const oldest = Math.min(...forDay.map((r) => r.fetchedAt));
      seen.set(d, {
        status: forDay.every((r) => r.status === 'available') ? 'available' : 'unavailable',
        fetchedAt: oldest,
      });
    }

    // Newest first, so the chart fills from today backwards.
    for (const date of datesToFetch(dates, seen, now).reverse()) {
      const report = await client.salesReport({
        vendorNumber,
        frequency: 'DAILY',
        reportDate: date,
      });
      for (const app of apps) {
        const metrics = report
          ? await summarizeSalesReport(report, { appleId: app.appleId, sku: app.sku })
          : null;
        deps.sales.upsert({
          appId: app.id,
          date,
          status: report ? 'available' : 'unavailable',
          raw: metrics,
          fetchedAt: now,
        });
      }
      fetched++;
    }
  } catch (err) {
    healthCode = toAppError(err).code;
    error = toAppError(err).message;
  }
  deps.settings.set(statusKey(credentialId), { at: now, error });
  recordSyncHealth(deps.settings, 'sales', credentialId, healthCode, now);
  deps.emit({ type: 'sales.synced', credentialId, fetched, failed: error !== null });
}

/** Keys that can sync: App Store keys with a vendor number, Play keys with a reports bucket. */
export function salesCredentials(apps: App[], getCred: Deps['credentials']['get']) {
  const asc = new Set(apps.map((a) => a.ascCredentialId).filter((id): id is string => !!id));
  const play = new Set(
    apps
      .filter((a) => a.packageName)
      .map((a) => a.playCredentialId)
      .filter((id): id is string => !!id),
  );
  return [
    ...[...asc].filter((id) => vendorOf(getCred(id)) !== null),
    ...[...play].filter((id) => bucketOf(getCred(id)) !== null),
  ];
}

/** One app's last `days` days in one store, plus the period before for comparison. */
export function salesSummary(
  appId: string,
  days: number,
  deps: Pick<Deps, 'apps' | 'credentials' | 'sales' | 'settings' | 'now'>,
  store: SalesStore = 'app_store',
): SalesSummary {
  const now = deps.now?.() ?? Date.now();
  const app = deps.apps.get(appId);
  if (!app) throw appError('NOT_FOUND', 'This app was removed from Daybreak.');
  const stores: SalesStore[] = [
    ...(app.ascAppId && app.ascCredentialId ? (['app_store'] as const) : []),
    ...(app.packageName && app.playCredentialId ? (['google_play'] as const) : []),
  ];
  const dates = dayRange(days, now);
  const before = dayRange(days, now, days + 1);
  const credentialId =
    store === 'app_store'
      ? app.ascAppId
        ? app.ascCredentialId
        : null
      : app.packageName
        ? app.playCredentialId
        : null;
  const cred = credentialId ? deps.credentials.get(credentialId) : null;
  const setup = !credentialId
    ? 'no_app_store'
    : store === 'app_store'
      ? vendorOf(cred)
        ? 'ready'
        : 'needs_vendor'
      : bucketOf(cred)
        ? 'ready'
        : 'needs_bucket';
  const rows = deps.sales.range([appId], before[0] ?? '', dates.at(-1) ?? '', store);
  const series = salesSeries(dates, rows);
  const status = credentialId ? deps.settings.get(statusKey(credentialId), StatusSchema) : null;
  return {
    store,
    stores,
    setup,
    credentialId,
    days: series,
    totals: totalSales(series),
    previous: totalSales(salesSeries(before, rows)),
    lastSyncedAt: status?.at ?? deps.sales.lastFetchedAt([appId], store),
    lastError: status?.error ?? null,
  };
}

/** The latest day any app has a published report for, added up across apps. */
export function salesOverview(deps: Pick<Deps, 'apps' | 'credentials' | 'sales'>): SalesOverview {
  const apps = deps.apps.list().filter((a) => a.ascAppId && a.ascCredentialId);
  const ids = apps.map((a) => a.id);
  const configured = salesCredentials(apps, deps.credentials.get).length > 0;
  const date = deps.sales.latestAvailable(ids);
  if (!date) return { configured, date: null, firstTimeDownloads: 0, proceeds: [], apps: [] };
  const rows = deps.sales.range(ids, date, date);
  const [all] = salesSeries([date], rows);
  return {
    configured,
    date,
    firstTimeDownloads: all?.metrics?.firstTimeDownloads ?? 0,
    proceeds: all?.metrics?.proceeds ?? [],
    apps: ids.flatMap((id) => {
      const [d] = salesSeries(
        [date],
        rows.filter((r) => r.appId === id),
      );
      return d?.metrics
        ? [
            {
              appId: id,
              firstTimeDownloads: d.metrics.firstTimeDownloads,
              proceeds: d.metrics.proceeds,
            },
          ]
        : [];
    }),
  };
}

const hasVersions = (raw: unknown) =>
  typeof raw === 'object' && raw !== null && Array.isArray(Reflect.get(raw, 'versions'));
