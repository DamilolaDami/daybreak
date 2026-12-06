import { z } from 'zod';
import {
  CompetitorChangeSchema,
  CompetitorSnapshotSchema,
  type App,
  type CompetitorChange,
} from '@daybreak/contracts';
import { diffCompetitor, snapshotOf } from '@daybreak/core';
import { lookupStoreApps } from '@daybreak/connector-app-store-connect';
import type { AsoRepo, SettingsRepo } from '@daybreak/db';
import { readKeywords, trackedKeywords } from './aso-sync';

/**
 * Competitor watch: the apps that rank most often for your tracked keywords
 * are looked up on the public App Store once a day, and anything that changed
 * on their listing (version, rating, price, name, description, screenshots)
 * goes into the next morning brief. Only a snapshot and a short change log are
 * kept, never their text.
 */
const WATCH = 5;
const EVERY_MS = 20 * 3_600_000;
const KEEP_MS = 14 * 86_400_000;
const lastKey = 'competitors.checkedAt';
const snapKey = (appId: string) => `competitors.snapshot:${appId}`;
const logKey = (appId: string) => `competitors.changes:${appId}`;
const Snapshots = z.array(CompetitorSnapshotSchema).max(20);
const Changes = z.array(CompetitorChangeSchema).max(100);

export interface CompetitorWatchDeps {
  apps: { list(): App[]; get(id: string): App | null };
  aso: AsoRepo;
  settings: SettingsRepo;
  lookup?: typeof lookupStoreApps;
  now?: () => number;
}

/** The apps to watch for one of yours: frequent rivals in its keyword results, never your own apps. */
export function watchedFor(appId: string, deps: CompetitorWatchDeps) {
  if (!trackedKeywords(deps.settings, appId).keywords.length) return null;
  const own = new Set(deps.apps.list().flatMap((a) => (a.ascAppId ? [a.ascAppId] : [])));
  const k = readKeywords(appId, false, deps);
  return {
    country: k.country,
    ids: k.competitors
      .filter((c) => !own.has(c.id))
      .slice(0, WATCH)
      .map((c) => c.id),
  };
}

export const competitorWatchDue = (deps: CompetitorWatchDeps) =>
  (deps.now?.() ?? Date.now()) - (deps.settings.get(lastKey, z.number()) ?? 0) >= EVERY_MS;

/** Look every watched competitor up once and log what changed. Returns new changes. */
export async function watchCompetitors(deps: CompetitorWatchDeps): Promise<CompetitorChange[]> {
  const now = deps.now?.() ?? Date.now();
  deps.settings.set(lastKey, now);
  const found: CompetitorChange[] = [];
  for (const app of deps.apps.list()) {
    const w = watchedFor(app.id, deps);
    if (!w?.ids.length) continue;
    // One storefront that won't answer shouldn't stop the others.
    const listings = await (deps.lookup ?? lookupStoreApps)(w.ids, w.country).catch(() => null);
    if (!listings) continue;
    const before = new Map(
      (deps.settings.get(snapKey(app.id), Snapshots) ?? []).map((s) => [s.id, s]),
    );
    const changes = listings.flatMap((l) =>
      diffCompetitor({ appId: app.id, before: before.get(l.id) ?? null, now: l, at: now }),
    );
    deps.settings.set(
      snapKey(app.id),
      listings.map((l) => snapshotOf(l, now)),
    );
    const log = (deps.settings.get(logKey(app.id), Changes) ?? []).filter(
      (c) => now - c.at < KEEP_MS,
    );
    deps.settings.set(logKey(app.id), [...log, ...changes].slice(-100));
    found.push(...changes);
  }
  return found;
}

/** Changes logged in the last two weeks, newest first, for the brief and the agent. */
export function competitorChanges(
  deps: Pick<CompetitorWatchDeps, 'apps' | 'settings'>,
  appId?: string,
) {
  const ids = appId ? [appId] : deps.apps.list().map((a) => a.id);
  return ids
    .flatMap((id) => deps.settings.get(logKey(id), Changes) ?? [])
    .sort((a, b) => b.at - a.at);
}
