import { recordSyncHealth } from './sync-health';
import type { ErrorCode } from '@daybreak/contracts';
import { z } from 'zod';
import {
  CrashIssueSchema,
  type App,
  type AppEvent,
  type CrashList,
  type CrashOverview,
} from '@daybreak/contracts';
import { crashSignal, rankCrashes, toAppError, type StoredCredential } from '@daybreak/core';
import { createSentryClient } from '@daybreak/connector-sentry';
import type { CrashAlert, createCrashRepo, SettingsRepo } from '@daybreak/db';
import type { WorkerRequests } from '../shared/worker-protocol';

export const CRASH_JOB = 'crashes.sync';
export const crashKey = (credentialId: string) => `crashes.sync:${credentialId}`;
/** Release lookups cost one request each, so only the top issues get one per sync. */
const RELEASE_LOOKUPS = 12;

const StatusSchema = z.object({ at: z.number(), error: z.string().nullable() });
const statusKey = (credentialId: string) => `crashes.status.${credentialId}`;
const LinksSchema = z.record(
  z.string(),
  z.object({ org: z.string(), id: z.string(), slug: z.string(), name: z.string() }),
);
export type SentryLinks = z.infer<typeof LinksSchema>;

/** App → Sentry project links live in the token's metadata as JSON. */
export function linksOf(c: StoredCredential | null): SentryLinks {
  if (c?.kind !== 'sentry' || !c.meta.links) return {};
  try {
    const parsed = LinksSchema.safeParse(JSON.parse(c.meta.links));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

export interface CrashDeps {
  apps: { list(): App[]; get(id: string): App | null };
  credentials: { get(id: string): StoredCredential | null; list(): StoredCredential[] };
  crashes: ReturnType<typeof createCrashRepo>;
  settings: SettingsRepo;
  secret(credentialId: string): Promise<WorkerRequests['secret.forCredential']['result']>;
  emit(e: AppEvent): void;
  now?: () => number;
}

/** Sentry tokens that link at least one app (optionally a given app). */
export function crashCredentials(deps: Pick<CrashDeps, 'credentials'>, appId?: string) {
  return deps.credentials
    .list()
    .filter((c) => {
      const links = linksOf(c);
      return appId ? Boolean(links[appId]) : Object.keys(links).length > 0;
    })
    .map((c) => c.id);
}

/** Pull each linked app's unresolved issues, score them, and save them. */
export async function syncCrashes(credentialId: string, deps: CrashDeps) {
  const now = deps.now?.() ?? Date.now();
  const links = linksOf(deps.credentials.get(credentialId));
  const alerts: CrashAlert[] = [];
  let error: string | null = null;
  let healthCode: ErrorCode | null = null;
  try {
    const s = await deps.secret(credentialId);
    if (s.kind !== 'sentry') return;
    const client = createSentryClient(s.secret, { baseUrl: s.meta.baseUrl });
    // Resolves region URLs for each org before reading issues.
    await client.listOrganizations();
    for (const [appId, project] of Object.entries(links)) {
      if (!deps.apps.get(appId)) continue;
      const known = new Map(deps.crashes.unresolved([appId]).map((i) => [i.externalId, i]));
      const issues = await client.listIssues(project.org, project.id, 50);
      const scored = issues.map((i) => ({ issue: i, ...crashSignal(i, now) }));
      // Look up releases for what's urgent first, then the busiest; reuse ones already known.
      const lookups = rankCrashes(scored.map((x) => ({ ...x, lastSeen: x.issue.lastSeen })))
        .filter((x) => !known.get(x.issue.id)?.release)
        .slice(0, RELEASE_LOOKUPS);
      const releases = new Map<string, string | null>();
      for (const x of lookups)
        releases.set(
          x.issue.id,
          await client.firstRelease(project.org, x.issue.id).catch(() => null),
        );
      alerts.push(
        ...deps.crashes.replaceForApp(
          appId,
          scored.map(({ issue, events24h, median7d, signal }) => ({
            externalId: issue.id,
            shortId: issue.shortId,
            title: issue.title,
            culprit: issue.culprit,
            level: issue.level,
            permalink: issue.permalink,
            firstSeen: issue.firstSeen,
            lastSeen: issue.lastSeen,
            events24h,
            median7d,
            daily: issue.daily.slice(-14),
            users: issue.users,
            release: releases.get(issue.id) ?? known.get(issue.id)?.release ?? null,
            status: issue.status,
            signal,
            raw: { org: project.org, project: project.slug, id: issue.id },
          })),
          now,
        ),
      );
    }
  } catch (err) {
    healthCode = toAppError(err).code;
    error = toAppError(err).message;
  }
  deps.settings.set(statusKey(credentialId), { at: now, error });
  recordSyncHealth(deps.settings, 'crashes', credentialId, healthCode, now);
  deps.emit({
    type: 'crashes.synced',
    credentialId,
    alerts: alerts.slice(0, 20),
    failed: error !== null,
  });
}

/** One app's crash list for the Crashes tab and the agent. */
export function crashList(appId: string, deps: CrashDeps): CrashList {
  const sentry = deps.credentials.list().filter((c) => c.kind === 'sentry');
  const cred = sentry.find((c) => linksOf(c)[appId]);
  const project = cred ? (linksOf(cred)[appId] ?? null) : null;
  const status = cred ? deps.settings.get(statusKey(cred.id), StatusSchema) : null;
  return {
    setup: sentry.length === 0 ? 'no_key' : project ? 'ready' : 'not_linked',
    project,
    issues: project ? rankCrashes(deps.crashes.unresolved([appId])) : [],
    lastSyncedAt: status?.at ?? null,
    lastError: status?.error ?? null,
  };
}

/** Where an issue lives in Sentry, for the agent's stack trace tool in main. */
export function crashRef(input: unknown, deps: CrashDeps) {
  const row = deps.crashes.get(z.object({ id: z.string() }).parse(input).id);
  if (!row) return null;
  const raw = z.object({ org: z.string(), id: z.string() }).safeParse(row.raw);
  const cred = deps.credentials.list().find((c) => linksOf(c)[row.appId]);
  if (!raw.success || !cred) return null;
  // Zod drops `raw`, so only the contract's fields leave the worker.
  return {
    issue: CrashIssueSchema.parse(row),
    org: raw.data.org,
    sentryId: raw.data.id,
    credentialId: cred.id,
  };
}

/** Every app's unresolved crashes, ranked together, for the Crashes view. */
export function crashOverview(deps: CrashDeps): CrashOverview {
  const sentry = deps.credentials.list().filter((c) => c.kind === 'sentry');
  const apps = deps.apps.list();
  const links = new Map(sentry.flatMap((c) => Object.entries(linksOf(c))));
  const linked = apps.flatMap((a) => {
    const project = links.get(a.id);
    return project ? [{ appId: a.id, project }] : [];
  });
  const statuses = sentry.flatMap((c) => {
    const s = deps.settings.get(statusKey(c.id), StatusSchema);
    return s ? [s] : [];
  });
  return {
    setup: sentry.length === 0 ? 'no_key' : linked.length ? 'ready' : 'not_linked',
    linked,
    unlinked: apps.filter((a) => !links.has(a.id)).map((a) => a.id),
    issues: rankCrashes(deps.crashes.unresolved(linked.map((l) => l.appId))).slice(0, 300),
    lastSyncedAt: statuses.length ? Math.max(...statuses.map((s) => s.at)) : null,
    lastError: statuses.find((s) => s.error)?.error ?? null,
  };
}
