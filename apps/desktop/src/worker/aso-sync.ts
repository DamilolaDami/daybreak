import { recordSyncHealth } from './sync-health';
import type { ErrorCode } from '@daybreak/contracts';
import { z } from 'zod';
import {
  TrackedKeywordsSchema,
  type App,
  type AppEvent,
  type AsoFunnel,
  type AsoKeywords,
  type TrackedKeywords,
} from '@daybreak/contracts';
import {
  appError,
  dayRange,
  funnelSummary,
  isoDay,
  keywordSummary,
  toAppError,
} from '@daybreak/core';
import {
  createAscClient,
  downloadSegment,
  engagementInstances,
  findAnalyticsRequest,
  instanceSegments,
  rankOf,
  searchStore,
  summarizeEngagement,
  summarizeTerritories,
  type FunnelRow,
  type TerritoryRow,
} from '@daybreak/connector-app-store-connect';
import type { AsoRepo, SettingsRepo } from '@daybreak/db';
import type { WorkerRequests } from '../shared/worker-protocol';
import { saveTerritories } from './aso-territories';

export const ASO_JOB = 'aso.sync';
export const asoKey = (appId: string) => `aso.sync:${appId}`;

/** A first sync reads this many daily reports; later ones only what's new. */
const BACKFILL = 90;
/** Apple asks for about 20 search calls a minute. */
const SEARCH_GAP_MS = 3_200;

const StatusSchema = z.object({
  at: z.number(),
  error: z.string().nullable(),
  /** Apple has an active ongoing report request for this app. */
  requested: z.boolean(),
});
// `v` is the shape of the saved top 10. Bump it when that shape gains a
// field the UI needs (v2: iconUrl), so today's rows are fetched again.
const RANK_ROW_VERSION = 2;
const KeywordStatusSchema = z.object({
  at: z.number(),
  error: z.string().nullable(),
  v: z.number().int().optional(),
});
const ProcessedSchema = z.array(z.string()).max(400);

const statusKey = (appId: string) => `aso.status:${appId}`;
const kwStatusKey = (appId: string) => `aso.kwstatus:${appId}`;
const processedKey = (appId: string) => `aso.processed:${appId}`;
// What each processed report was read for. v2 also keeps territories, so
// reports processed before that are read once more.
const READ_VERSION = 2;
const readVersionKey = (appId: string) => `aso.readv:${appId}`;
const trackedKey = (appId: string) => `aso.keywords:${appId}`;

export interface AsoDeps {
  apps: { list(): App[]; get(id: string): App | null };
  aso: AsoRepo;
  settings: SettingsRepo;
  secret(credentialId: string): Promise<WorkerRequests['secret.forCredential']['result']>;
  emit(e: AppEvent): void;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export const trackedKeywords = (s: SettingsRepo, appId: string): TrackedKeywords =>
  s.get(trackedKey(appId), TrackedKeywordsSchema) ?? TrackedKeywordsSchema.parse({});

export function setTrackedKeywords(s: SettingsRepo, appId: string, next: TrackedKeywords) {
  s.set(
    trackedKey(appId),
    TrackedKeywordsSchema.parse({
      country: next.country,
      keywords: [...new Set(next.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean))],
    }),
  );
}

/** Apps worth syncing: on the App Store, or with keywords to track. */
export const asoApps = (apps: App[], s: SettingsRepo) =>
  apps.filter((a) => (a.ascAppId && a.ascCredentialId) || trackedKeywords(s, a.id).keywords.length);

async function syncFunnel(app: App, deps: AsoDeps) {
  if (!app.ascCredentialId || !app.ascAppId) return;
  const ascAppId = app.ascAppId;
  const s = await deps.secret(app.ascCredentialId);
  const { issuerId, keyId } = s.meta;
  if (s.kind !== 'asc' || !issuerId || !keyId)
    throw appError('NOT_FOUND', 'The App Store key is incomplete. Add it again.');
  const http = createAscClient(
    { issuerId, keyId, privateKey: s.secret },
    { priority: 'background', ...(deps.fetch ? { fetch: deps.fetch } : {}) },
  );
  const request = await findAnalyticsRequest(http, ascAppId);
  const requested = Boolean(request && !request.stopped);
  const save = (error: string | null) => {
    deps.settings.set(statusKey(app.id), { at: deps.now?.() ?? Date.now(), error, requested });
    recordSyncHealth(
      deps.settings,
      'analytics',
      app.id,
      error ? 'UNKNOWN' : null,
      deps.now?.() ?? Date.now(),
    );
  };
  if (!request || !requested) return save(null);

  const current = deps.settings.get(readVersionKey(app.id), z.number()) === READ_VERSION;
  const done = new Set(
    current ? (deps.settings.get(processedKey(app.id), ProcessedSchema) ?? []) : [],
  );
  const todo = (await engagementInstances(http, request.id))
    .filter((i) => !done.has(i.processingDate))
    .slice(0, BACKFILL)
    .reverse();
  for (const inst of todo) {
    const rows: FunnelRow[] = [];
    const places: TerritoryRow[] = [];
    // Segment URLs expire after 5 minutes: list them right before downloading.
    for (const seg of await instanceSegments(http, inst.id)) {
      const text = await downloadSegment(seg.url, seg.checksum, deps.fetch);
      rows.push(...summarizeEngagement(text, ascAppId));
      places.push(...summarizeTerritories(text, ascAppId));
    }
    saveTerritories(app.id, inst.processingDate, places, deps);
    const byDate = new Map<string, FunnelRow[]>();
    for (const r of rows) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]);
    for (const [date, list] of byDate) {
      // Segments of one instance can repeat a day+source; add them up.
      const merged = new Map<string, FunnelRow>();
      for (const r of list) {
        const m = merged.get(r.source);
        merged.set(
          r.source,
          m
            ? {
                ...m,
                impressions: m.impressions + r.impressions,
                pageViews: m.pageViews + r.pageViews,
                gets: m.gets + r.gets,
              }
            : r,
        );
      }
      deps.aso.putFunnelDay(
        app.id,
        date,
        [...merged.values()].map((r) => ({
          ...r,
          raw: { processingDate: inst.processingDate, ...r },
        })),
      );
    }
    done.add(inst.processingDate);
    deps.settings.set(processedKey(app.id), [...done].sort().slice(-400));
  }
  deps.settings.set(readVersionKey(app.id), READ_VERSION);
  save(null);
}

async function checkKeywords(app: App, deps: AsoDeps, force: boolean) {
  const tracked = trackedKeywords(deps.settings, app.id);
  if (tracked.keywords.length === 0) return;
  const now = deps.now?.() ?? Date.now();
  const today = isoDay(now);
  const last = deps.settings.get(kwStatusKey(app.id), KeywordStatusSchema);
  // Once a day is enough: search ranks move slowly and Apple rate-limits.
  const fresh = last && isoDay(last.at) === today && !last.error && last.v === RANK_ROW_VERSION;
  if (!force && fresh) return;
  const sleep = deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let error: string | null = null;
  let healthCode: ErrorCode | null = null;
  for (const [i, keyword] of tracked.keywords.entries()) {
    if (i > 0) await sleep(SEARCH_GAP_MS);
    try {
      const results = await searchStore(keyword, tracked.country, deps.fetch);
      deps.aso.putRank({
        appId: app.id,
        keyword,
        country: tracked.country,
        date: today,
        rank: app.ascAppId ? rankOf(results, app.ascAppId) : null,
        raw: results.slice(0, 10).map((r) => ({
          id: r.id,
          name: r.name,
          rating: r.rating,
          ratings: r.ratings,
          iconUrl: r.iconUrl,
        })),
      });
    } catch (err) {
      healthCode = toAppError(err).code;
      error = toAppError(err).message;
      if (toAppError(err).code === 'RATE_LIMITED') break;
    }
  }
  deps.settings.set(kwStatusKey(app.id), { at: now, error, v: RANK_ROW_VERSION });
  recordSyncHealth(deps.settings, 'keywords', app.id, healthCode, now);
}

/** The job: new analytics reports, then today's keyword ranks. */
export async function syncAso(appId: string, deps: AsoDeps, force = false) {
  const app = deps.apps.get(appId);
  if (!app) return;
  let failed = false;
  try {
    await syncFunnel(app, deps);
  } catch (err) {
    failed = true;
    recordSyncHealth(
      deps.settings,
      'analytics',
      app.id,
      toAppError(err).code,
      deps.now?.() ?? Date.now(),
    );
    const prev = deps.settings.get(statusKey(app.id), StatusSchema);
    deps.settings.set(statusKey(app.id), {
      at: deps.now?.() ?? Date.now(),
      error: toAppError(err).message,
      requested: prev?.requested ?? false,
    });
  }
  try {
    await checkKeywords(app, deps, force);
  } catch (err) {
    recordSyncHealth(
      deps.settings,
      'keywords',
      app.id,
      toAppError(err).code,
      deps.now?.() ?? Date.now(),
    );
    failed = true;
  }
  deps.emit({ type: 'aso.synced', appId, failed });
}

export function readFunnel(
  appId: string,
  days: number,
  deps: Pick<AsoDeps, 'apps' | 'aso' | 'settings' | 'now'>,
): AsoFunnel {
  const app = deps.apps.get(appId);
  if (!app) throw appError('NOT_FOUND', 'App not found');
  const now = deps.now?.() ?? Date.now();
  const all = dayRange(days * 2, now);
  const dates = all.slice(days);
  const status = deps.settings.get(statusKey(appId), StatusSchema);
  const rows = deps.aso.funnel(appId, all[0] ?? '', all.at(-1) ?? '');
  const hasData = deps.aso.latestFunnelDate(appId) !== null;
  return funnelSummary({
    rows,
    dates,
    previousDates: all.slice(0, days),
    setup:
      !app.ascAppId || !app.ascCredentialId
        ? 'needs_asc'
        : hasData
          ? 'ready'
          : status?.requested
            ? 'waiting'
            : 'off',
    lastSyncedAt: status?.at ?? null,
    lastError: status?.error ?? null,
  });
}

export function readKeywords(
  appId: string,
  checking: boolean,
  deps: Pick<AsoDeps, 'apps' | 'aso' | 'settings' | 'now'>,
): AsoKeywords {
  const app = deps.apps.get(appId);
  if (!app) throw appError('NOT_FOUND', 'App not found');
  const tracked = trackedKeywords(deps.settings, appId);
  const since = isoDay((deps.now?.() ?? Date.now()) - 40 * 86_400_000);
  return keywordSummary({
    rows: deps.aso.ranks(appId, since),
    keywords: tracked.keywords,
    country: tracked.country,
    ascAppId: app.ascAppId,
    checking,
    lastError: deps.settings.get(kwStatusKey(appId), KeywordStatusSchema)?.error ?? null,
  });
}
