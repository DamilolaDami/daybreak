import type { App, Store } from '@daybreak/contracts';
import { toAppError } from '../errors';
import type { AppRef, ReviewRepo, ReviewSource } from '../ports';

export function appRefFor(app: App, store: Store): AppRef | null {
  if (store === 'app_store') return app.ascAppId ? { store, storeAppId: app.ascAppId } : null;
  return app.packageName ? { store, storeAppId: app.packageName } : null;
}

/** Re-read a few days before the newest stored review to catch edits and replies. */
export const SYNC_OVERLAP_MS = 3 * 24 * 60 * 60_000;

export interface SyncResult {
  added: number;
  updated: number;
  /** A failing store never blocks the other one. */
  errors: { store: Store; code: string; message: string }[];
}

export function makeSyncReviews(deps: { sources: ReviewSource[]; reviews: ReviewRepo }) {
  return async function syncReviews(app: App): Promise<SyncResult> {
    const result: SyncResult = { added: 0, updated: 0, errors: [] };
    for (const source of deps.sources) {
      const ref = appRefFor(app, source.store);
      if (!ref) continue;
      const latest = deps.reviews.latestTimestamp(app.id, source.store);
      const opts = latest === undefined ? {} : { since: latest - SYNC_OVERLAP_MS };
      try {
        for await (const r of source.listReviews(ref, opts)) {
          const res = deps.reviews.upsert(app.id, source.store, r);
          if (res === 'added') result.added++;
          else if (res === 'updated') result.updated++;
        }
      } catch (err) {
        const e = toAppError(err);
        result.errors.push({ store: source.store, code: e.code, message: e.message });
      }
    }
    return result;
  };
}
