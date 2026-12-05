import { z } from 'zod';
import {
  ActivityDataSchema,
  ErrorCodeSchema,
  SyncHealthSchema,
  type App,
  type ActivityData,
  type SyncSource,
} from '@daybreak/contracts';
import type { StoredCredential } from '@daybreak/core';
import { canRetryReadJob, type createActivityRepo, type SettingsRepo } from '@daybreak/db';
import { syncHealthKey } from './sync-health';
import { linksOf } from './crash-sync';
import { trackedKeywords } from './aso-sync';

const Scope = z.object({ appId: z.string().optional(), credentialId: z.string().optional() });
const TITLES: Record<string, string> = {
  'reviews.sync': 'Sync reviews',
  'sales.sync': 'Sync sales',
  'crashes.sync': 'Sync crashes',
  'aso.sync': 'Sync search & analytics',
  'plan.apply': 'Apply approved plan',
  'brief.refresh': 'Prepare morning brief',
};
export function readActivity(deps: {
  apps: App[];
  credentials: StoredCredential[];
  settings: SettingsRepo;
  jobs: ReturnType<typeof createActivityRepo>;
}): ActivityData {
  const connections: ActivityData['connections'] = [];
  const add = (
    source: SyncSource,
    scopeId: string,
    label: string,
    detail: string,
    appId: string | null,
    setup = false,
  ) => {
    const health = deps.settings.get(syncHealthKey(source, scopeId), SyncHealthSchema);
    connections.push({
      id: `${source}:${scopeId}`,
      source,
      scopeId,
      label,
      detail,
      appId,
      status: setup ? 'setup' : health ? (health.errorCode ? 'error' : 'ok') : 'unchecked',
      attemptedAt: health?.attemptedAt ?? null,
      lastSuccessAt: health?.lastSuccessAt ?? null,
      errorCode: health?.errorCode ?? null,
      canCheck: !setup && source !== 'store',
    });
  };
  for (const app of deps.apps) {
    if (app.ascCredentialId || app.playCredentialId)
      add('reviews', app.id, `${app.name} · Reviews`, 'Store reviews', app.id);
    if (app.ascCredentialId && app.ascAppId)
      add('store', app.id, `${app.name} · Store status`, 'Build processing and App Review', app.id);
    if (app.ascCredentialId && app.ascAppId)
      add('analytics', app.id, `${app.name} · Analytics`, 'App Store reports', app.id);
    if (trackedKeywords(deps.settings, app.id).keywords.length)
      add('keywords', app.id, `${app.name} · Keywords`, 'App Store search ranks', app.id);
  }
  for (const c of deps.credentials) {
    if (c.kind === 'asc' || c.kind === 'play')
      add(
        'sales',
        c.id,
        `${c.label} · Sales`,
        c.kind === 'asc' ? 'App Store Connect' : 'Google Play',
        null,
        c.kind === 'asc' ? !c.vendorNumber : !c.reportsBucket,
      );
    if (c.kind === 'sentry')
      add(
        'crashes',
        c.id,
        `${c.label} · Crashes`,
        'Sentry projects',
        null,
        Object.keys(linksOf(c)).length === 0,
      );
  }
  return ActivityDataSchema.parse({
    at: Date.now(),
    counts: deps.jobs.counts(),
    connections,
    jobs: deps.jobs.recent().map((job) => {
      const parsed = Scope.safeParse(job.payloadJson);
      const scope = parsed.success ? parsed.data : {};
      const label =
        deps.apps.find((a) => a.id === scope.appId)?.name ??
        deps.credentials.find((c) => c.id === scope.credentialId)?.label ??
        null;
      const code = ErrorCodeSchema.safeParse(job.lastErrorCode);
      return {
        id: job.id,
        title: TITLES[job.type] ?? 'Background task',
        scope: label,
        status: job.status,
        createdAt: job.createdAt,
        startedAt: job.startedAt,
        finishedAt: job.finishedAt,
        runAt: job.runAt,
        attempts: job.attempts,
        maxAttempts: job.maxAttempts,
        errorCode: code.success ? code.data : null,
        hasError: Boolean(job.lastError),
        canRetry: canRetryReadJob(job) && Boolean(label),
      };
    }),
  });
}
