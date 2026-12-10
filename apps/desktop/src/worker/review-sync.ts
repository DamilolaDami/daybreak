import { ErrorCodeSchema } from '@daybreak/contracts';
import { recordSyncHealth } from './sync-health';
import { AppSettingsSchema, DEFAULT_SETTINGS, syncIsDue } from '@daybreak/contracts';
import { z } from 'zod';
import type { App, SyncState } from '@daybreak/contracts';
import {
  makeSyncReviews,
  toAppError,
  type ReviewRepo,
  type ReviewSource,
  type SyncResult,
} from '@daybreak/core';
import { ascReviewSource, createAscClient } from '@daybreak/connector-app-store-connect';
import {
  createPlayClient,
  parseServiceAccount,
  playReviewSource,
} from '@daybreak/connector-google-play';
import type { SettingsRepo } from '@daybreak/db';
import type { WorkerRequests } from '../shared/worker-protocol';

export const SYNC_JOB = 'reviews.sync';
export const SYNC_EVERY_MS = 60 * 60_000;
export const syncKey = (appId: string) => `reviews.sync:${appId}`;
const stateKey = (appId: string) => `sync.reviews.${appId}`;

const Stored = z.object({
  lastSyncAt: z.number(),
  added: z.number(),
  updated: z.number(),
  errors: z.array(
    z.object({
      store: z.enum(['app_store', 'google_play']),
      code: z.string(),
      message: z.string(),
    }),
  ),
});

export const hasStores = (a: App) =>
  Boolean((a.ascCredentialId && a.ascAppId) || (a.playCredentialId && a.packageName));

export interface ReviewSyncDeps {
  reviews: ReviewRepo;
  settings: SettingsRepo;
  secret(credentialId: string): Promise<WorkerRequests['secret.forCredential']['result']>;
}

/**
 * Build the review sources an app is linked to. Secrets are fetched from main
 * for this run only and live in these closures until the job ends.
 */
async function sourcesFor(
  app: App,
  deps: ReviewSyncDeps,
): Promise<{ sources: ReviewSource[]; errors: SyncResult['errors'] }> {
  const sources: ReviewSource[] = [];
  const errors: SyncResult['errors'] = [];
  if (app.ascCredentialId && app.ascAppId) {
    try {
      const s = await deps.secret(app.ascCredentialId);
      const { issuerId, keyId } = s.meta;
      if (s.kind !== 'asc' || !issuerId || !keyId)
        throw new Error('App Store key is incomplete. Add it again.');
      sources.push(
        ascReviewSource(
          createAscClient({ issuerId, keyId, privateKey: s.secret }, { priority: 'background' }),
        ),
      );
    } catch (err) {
      const e = toAppError(err);
      errors.push({ store: 'app_store', code: e.code, message: e.message });
    }
  }
  if (app.playCredentialId && app.packageName) {
    try {
      const s = await deps.secret(app.playCredentialId);
      if (s.kind !== 'play') throw new Error('Google Play key is incomplete. Add it again.');
      sources.push(playReviewSource(createPlayClient(parseServiceAccount(s.secret))));
    } catch (err) {
      const e = toAppError(err);
      errors.push({ store: 'google_play', code: e.code, message: e.message });
    }
  }
  return { sources, errors };
}

export async function syncAppReviews(app: App, deps: ReviewSyncDeps): Promise<SyncResult> {
  const { sources, errors } = await sourcesFor(app, deps);
  const result = await makeSyncReviews({ sources, reviews: deps.reviews })(app);
  const all = { ...result, errors: [...errors, ...result.errors] };
  deps.settings.set(stateKey(app.id), { lastSyncAt: Date.now(), ...all });
  recordSyncHealth(
    deps.settings,
    'reviews',
    app.id,
    all.errors.length ? ErrorCodeSchema.catch('UNKNOWN').parse(all.errors[0]?.code) : null,
  );
  return all;
}

export function syncState(app: App, settings: SettingsRepo, syncing: boolean): SyncState {
  const s = settings.get(stateKey(app.id), Stored);
  return {
    appId: app.id,
    syncing,
    lastSyncAt: s?.lastSyncAt ?? null,
    added: s?.added ?? 0,
    updated: s?.updated ?? 0,
    errors: s?.errors ?? [],
  };
}

/** Apps whose last sync is older than the interval (or never ran). */
export function dueForSync(apps: App[], settings: SettingsRepo, now = Date.now()): App[] {
  const minutes = (settings.get('app', AppSettingsSchema) ?? DEFAULT_SETTINGS).reviewSyncMinutes;
  return apps.filter((a) => {
    if (!hasStores(a)) return false;
    const last = settings.get(stateKey(a.id), Stored)?.lastSyncAt;
    return syncIsDue(last ?? 0, minutes, now);
  });
}
