import { UpdateFeedSchema, UPDATE_FEED_URL, type UpdateStatus } from '@daybreak/contracts';
import { appError } from '@daybreak/core';

const CHECK_EVERY_MS = 6 * 60 * 60_000;
const ERROR_TTL_MS = 5 * 60_000;
const MAX_BYTES = 32 * 1024;

export function newerVersion(latest: string, current: string): boolean {
  const left = latest.split('.').map(Number);
  const right = (current.split('-')[0] ?? current).split('.').map(Number);
  if (right.length !== 3 || right.some((value) => !Number.isSafeInteger(value))) return false;
  for (let i = 0; i < 3; i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference) return difference > 0;
  }
  return current.includes('-');
}

/** A small, nonblocking app-update check. No source token or Apple key is sent. */
export function makeUpdateChecker(deps: {
  version: string;
  platform: string;
  arch: string;
  fetch?: typeof fetch;
  now?: () => number;
  openExternal(url: string): Promise<unknown>;
}) {
  const fetcher = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  let cached: UpdateStatus | null = null;
  let inFlight: Promise<UpdateStatus> | null = null;
  const base = () => ({ currentVersion: deps.version, checkedAt: now() });
  async function request(): Promise<UpdateStatus> {
    if (deps.platform !== 'darwin' || deps.arch !== 'arm64')
      return {
        ...base(),
        state: 'unsupported',
        message: 'Automatic update checks are available for the Apple silicon build.',
      };
    try {
      const response = await fetcher(UPDATE_FEED_URL, {
        signal: AbortSignal.timeout(15_000),
        headers: { Accept: 'application/json', 'User-Agent': `Daybreak/${deps.version}` },
      });
      if (response.status === 404)
        return {
          ...base(),
          state: 'error',
          message: 'No public update is published yet. Try again later.',
        };
      if (!response.ok) throw new Error('Update feed unavailable');
      if (Number(response.headers.get('content-length')) > MAX_BYTES)
        throw new Error('Update feed too large');
      const reader = response.body?.getReader();
      if (!reader) throw new Error('Missing update feed');
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_BYTES) throw new Error('Update feed too large');
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
        reader.releaseLock();
      }
      const bytes = Buffer.concat(chunks);
      const raw: unknown = JSON.parse(bytes.toString('utf8'));
      const release = UpdateFeedSchema.parse(raw);
      return newerVersion(release.version, deps.version)
        ? { ...base(), state: 'available', release }
        : { ...base(), state: 'current' };
    } catch {
      return {
        ...base(),
        state: 'error',
        message: 'Couldn’t check for updates. Your current version is still available to use.',
      };
    }
  }
  function check(force = false): Promise<UpdateStatus> {
    if (inFlight) return inFlight;
    const ttl = cached?.state === 'error' ? ERROR_TTL_MS : CHECK_EVERY_MS;
    if (!force && cached && now() - cached.checkedAt < ttl) return Promise.resolve(cached);
    inFlight = request()
      .then((status) => {
        cached = status;
        return status;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  }
  async function download() {
    const status = await check();
    if (status.state !== 'available')
      throw appError('UNAVAILABLE', 'No newer compatible version is available to download.');
    await deps.openExternal(status.release.downloadUrl);
    return { opened: true as const };
  }
  return { check, download };
}
