import { toAppError } from '@daybreak/core';
import type { ErrorCode } from '@daybreak/contracts';
import {
  StoreTransitionSchema,
  type App,
  type AppEvent,
  type Plan,
  type StoreStatusRead,
  type StoreTransition,
} from '@daybreak/contracts';
import { z } from 'zod';

/** App Review moves in hours, processing in minutes: every few minutes is plenty. */
export const WATCH_EVERY_MS = 5 * 60_000;

type AscApp = App & { ascCredentialId: string; ascAppId: string };

export interface StoreWatcherDeps {
  listApps(): Promise<App[]>;
  recordCheck?(appId: string, errorCode: ErrorCode | null): Promise<unknown>;
  /** Read builds and version states from App Store Connect (main holds the key). */
  readStatus(app: AscApp): Promise<StoreStatusRead>;
  /** Hand the read to the worker; it keeps the snapshot and returns what moved. */
  record(appId: string, read: StoreStatusRead): Promise<unknown>;
  /** True the first time a build is claimed for drafting. */
  claimDraft(appId: string, buildId: string): Promise<boolean>;
  /** Read the version now and save a draft release plan for this build (null: nothing to do). */
  draftRelease(appId: string, build: { id: string; version: string }): Promise<Plan | null>;
  emit(e: AppEvent): void;
  warn?(message: string): void;
}

const isAsc = (a: App): a is AscApp => Boolean(a.ascCredentialId && a.ascAppId);

/**
 * Polls App Store Connect for each connected app and turns changes into
 * events: a processed build gets a draft release plan (nothing is applied
 * until the user approves it), and App Review moves are announced.
 */
export function makeStoreWatcher(deps: StoreWatcherDeps) {
  let running = false;

  async function onBuild(t: Extract<StoreTransition, { kind: 'build_processed' }>) {
    let planId: string | null = null;
    // Drafted once per build, even if drafting fails (e.g. another version is open).
    if (t.version && (await deps.claimDraft(t.appId, t.buildId))) {
      try {
        const plan = await deps.draftRelease(t.appId, { id: t.buildId, version: t.version });
        planId = plan?.id ?? null;
      } catch (err) {
        deps.warn?.(`No release plan for build ${t.buildNumber}: ${(err as Error).message}`);
      }
    }
    deps.emit({ type: 'store.changed', transition: t, planId });
  }

  async function checkApp(app: AscApp) {
    const read = await deps.readStatus(app);
    const transitions = z.array(StoreTransitionSchema).parse(await deps.record(app.id, read));
    await deps.recordCheck?.(app.id, null);
    for (const t of transitions) {
      if (t.kind === 'build_processed') await onBuild(t);
      else deps.emit({ type: 'store.changed', transition: t, planId: null });
    }
  }

  async function tick() {
    if (running) return;
    running = true;
    try {
      for (const app of (await deps.listApps()).filter(isAsc)) {
        // One app failing (a revoked key, a network blip) never stops the rest.
        await checkApp(app).catch(async (err: unknown) => {
          await deps.recordCheck?.(app.id, toAppError(err).code);
          deps.warn?.(`Store status for ${app.name}: ${toAppError(err).message}`);
        });
      }
    } finally {
      running = false;
    }
  }

  return { tick };
}
