import { randomUUID } from 'node:crypto';
import type { App, CredentialSummary, SubscriptionMetrics } from '@daybreak/contracts';
import { appError, type SecretRef, type StoredCredential } from '@daybreak/core';
import { createRevenueCatClient } from '@daybreak/connector-revenuecat';
import { toSummary, type CredentialDb } from './credentials';
import { secrets } from './secrets';

const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { at: number; value: SubscriptionMetrics }>();
const list = (s: string | undefined) => (s ? s.split(',').filter(Boolean) : []);

/**
 * Verify the key with RevenueCat before anything is saved. The secret goes to
 * the keychain-backed store; SQLite only gets the project and its apps' ids.
 */
export async function connectRevenueCat(
  db: CredentialDb,
  apps: () => Promise<App[]>,
  secretKey: string,
): Promise<{ credential: CredentialSummary; linkedApps: number }> {
  const rc = createRevenueCatClient(secretKey);
  const [project] = await rc.listProjects();
  if (!project) throw appError('NOT_FOUND', 'This key can’t see any RevenueCat project.');
  const rcApps = await rc.listApps(project.id);
  const bundleIds = rcApps.flatMap((a) => (a.bundleId ? [a.bundleId] : []));
  const packageNames = rcApps.flatMap((a) => (a.packageName ? [a.packageName] : []));

  const existing = await db.findByFingerprint('revenuecat', project.id);
  const id = existing?.id ?? randomUUID();
  const secretRef: SecretRef = existing?.secretRef ?? `secret:revenuecat:${id}`;
  await (await secrets()).set(secretRef, secretKey.trim());
  const saved = await db.save({
    id,
    kind: 'revenuecat',
    label: `RevenueCat · ${project.name}`,
    last4: secretKey.trim().slice(-4),
    detail: `Project ${project.name} · ${rcApps.length} app${rcApps.length === 1 ? '' : 's'}`,
    secretRef,
    fingerprint: project.id,
    meta: {
      projectId: project.id,
      projectName: project.name,
      bundleIds: bundleIds.join(','),
      packageNames: packageNames.join(','),
    },
  });
  cache.clear();
  const linkedApps = (await apps()).filter(
    (a) =>
      (a.bundleId && bundleIds.includes(a.bundleId)) ||
      (a.packageName && packageNames.includes(a.packageName)),
  ).length;
  return { credential: toSummary(saved), linkedApps };
}

/** Project-wide subscription metrics for the RevenueCat project containing this app. */
export async function subscriptionMetrics(
  db: { list(): Promise<StoredCredential[]> },
  apps: () => Promise<App[]>,
  appId: string,
  now = Date.now(),
): Promise<SubscriptionMetrics> {
  const empty = (setup: SubscriptionMetrics['setup']): SubscriptionMetrics => ({
    setup,
    projectName: null,
    currency: 'USD',
    metrics: [],
    fetchedAt: null,
  });
  const app = (await apps()).find((a) => a.id === appId);
  if (!app) throw appError('NOT_FOUND', 'This app was removed from Daybreak.');
  const keys = (await db.list()).filter((c) => c.kind === 'revenuecat');
  if (keys.length === 0) return empty('no_key');
  const key = keys.find(
    (c) =>
      (app.bundleId && list(c.meta.bundleIds).includes(app.bundleId)) ||
      (app.packageName && list(c.meta.packageNames).includes(app.packageName)),
  );
  if (!key?.meta.projectId) return empty('not_linked');

  const hit = cache.get(key.id);
  if (hit && now - hit.at < CACHE_MS) return hit.value;
  const secret = await (await secrets()).get(key.secretRef);
  if (!secret)
    throw appError('NOT_FOUND', 'The RevenueCat key is missing from the keychain. Add it again.');
  const metrics = await createRevenueCatClient(secret).overview(key.meta.projectId);
  const value: SubscriptionMetrics = {
    setup: 'ready',
    projectName: key.meta.projectName ?? null,
    currency: 'USD',
    metrics,
    fetchedAt: now,
  };
  cache.set(key.id, { at: now, value });
  return value;
}
