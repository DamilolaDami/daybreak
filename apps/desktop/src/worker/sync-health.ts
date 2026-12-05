import { SyncHealthSchema, type ErrorCode, type SyncSource } from '@daybreak/contracts';
import type { SettingsRepo } from '@daybreak/db';

export const syncHealthKey = (source: SyncSource, scope: string) => `health.${source}:${scope}`;

/** Record checks separately from queue completion; many sync handlers return partial results. */
export function recordSyncHealth(
  settings: SettingsRepo,
  source: SyncSource,
  scope: string,
  code: ErrorCode | null,
  at = Date.now(),
) {
  const key = syncHealthKey(source, scope);
  const previous = settings.get(key, SyncHealthSchema);
  settings.set(key, {
    attemptedAt: at,
    lastSuccessAt: code ? (previous?.lastSuccessAt ?? null) : at,
    errorCode: code,
  });
}
