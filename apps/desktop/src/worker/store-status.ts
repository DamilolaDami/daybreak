import { z } from 'zod';
import {
  StoreStatusReadSchema,
  StoreStatusSnapshotSchema,
  type App,
  type StoreRejection,
  type StoreStatusSnapshot,
  type StoreTransition,
} from '@daybreak/contracts';
import { diffStoreStatus, rejectionsOf } from '@daybreak/core';
import type { SettingsRepo } from '@daybreak/db';

const key = (appId: string) => `store.status:${appId}`;

export const RecordStatusInputSchema = z.object({
  appId: z.string().uuid(),
  read: StoreStatusReadSchema,
});
export const MarkDraftedInputSchema = z.object({
  appId: z.string().uuid(),
  buildId: z.string().min(1),
});

interface Deps {
  settings: SettingsRepo;
  apps: { list(): App[] };
  now?: () => number;
}

export const snapshotOf = (s: SettingsRepo, appId: string): StoreStatusSnapshot | null =>
  s.get(key(appId), StoreStatusSnapshotSchema);

/**
 * Keep the latest read and return what moved since the previous one. Main
 * does the reading (it holds the key); the worker is the only DB writer.
 */
export function recordStoreStatus(raw: unknown, deps: Deps): StoreTransition[] {
  const { appId, read } = RecordStatusInputSchema.parse(raw);
  const { snapshot, transitions } = diffStoreStatus(
    appId,
    snapshotOf(deps.settings, appId),
    read,
    deps.now?.() ?? Date.now(),
  );
  deps.settings.set(key(appId), snapshot);
  return transitions;
}

/**
 * Remember that a build's release plan was drafted (or tried), so a later
 * pass never drafts it twice. Returns false if it was already marked.
 */
export function markDrafted(raw: unknown, deps: Deps): { first: boolean } {
  const { appId, buildId } = MarkDraftedInputSchema.parse(raw);
  const s = snapshotOf(deps.settings, appId);
  if (!s || s.drafted.includes(buildId)) return { first: false };
  deps.settings.set(key(appId), { ...s, drafted: [...s.drafted, buildId].slice(-200) });
  return { first: true };
}

/** Rejected versions across every app, for the brief. */
export function currentRejections(deps: Deps): StoreRejection[] {
  return rejectionsOf(
    deps.apps
      .list()
      .map((a) => snapshotOf(deps.settings, a.id))
      .filter((s): s is StoreStatusSnapshot => s !== null),
  );
}
