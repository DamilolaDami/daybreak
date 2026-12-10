import { appError } from '@daybreak/core';

/**
 * App Store Connect allows a fixed number of requests per hour per key and
 * reports what's left in `X-Rate-Limit: user-hour-lim:3600;user-hour-rem:3545;`.
 * One gate per key (per process) remembers the latest count, so background
 * syncs stop while some budget is left for what the user or agent is doing,
 * and after a 429 nobody hammers Apple until the cool-down ends.
 */
export type Priority = 'user' | 'background';

const HOUR = 3_600_000;
/** Background work stops below this many requests left in the hour. */
export const BACKGROUND_RESERVE = 400;
const COOL_DOWN_MS = 60_000;

export interface RateGate {
  /** Throws RATE_LIMITED when this request shouldn't go out now. */
  before(priority: Priority): void;
  /** Reads the budget from a response; a 429 starts a cool-down. */
  after(status: number, headers: Headers): void;
  /** Milliseconds until requests may go out again (0 when they may). */
  waitMs(): number;
  state(): { limit: number | null; remaining: number | null; at: number | null };
}

export function parseRateLimit(header: string | null): { limit: number; remaining: number } | null {
  if (!header) return null;
  const limit = /user-hour-lim:(\d+)/.exec(header)?.[1];
  const remaining = /user-hour-rem:(\d+)/.exec(header)?.[1];
  return limit && remaining ? { limit: Number(limit), remaining: Number(remaining) } : null;
}

/** Seconds or an HTTP date, as Retry-After allows; null when absent or nonsense. */
export function retryAfterMs(header: string | null, now: number): number | null {
  if (!header) return null;
  const s = Number(header);
  if (Number.isFinite(s) && s >= 0) return s * 1000;
  const at = Date.parse(header);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

const minutes = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

export function createRateGate(now: () => number = Date.now): RateGate {
  let limit: number | null = null;
  let remaining: number | null = null;
  let at: number | null = null;
  let coolUntil = 0;

  return {
    before(priority) {
      const t = now();
      if (t < coolUntil)
        throw appError(
          'RATE_LIMITED',
          `App Store Connect’s hourly limit for this key is used up. Try again in about ${minutes(coolUntil - t)} min.`,
          true,
        );
      // A count older than an hour says nothing about this hour.
      const fresh = at !== null && t - at < HOUR;
      if (
        priority === 'background' &&
        fresh &&
        remaining !== null &&
        remaining < BACKGROUND_RESERVE
      )
        throw appError(
          'RATE_LIMITED',
          'Paused to save App Store Connect requests for you; it resumes within the hour.',
          true,
        );
    },
    after(status, headers) {
      const t = now();
      const r = parseRateLimit(headers.get('x-rate-limit'));
      if (r) {
        limit = r.limit;
        remaining = r.remaining;
        at = t;
      }
      if (status === 429) {
        remaining = 0;
        at = t;
        coolUntil = t + (retryAfterMs(headers.get('retry-after'), t) ?? COOL_DOWN_MS);
      }
    },
    waitMs: () => Math.max(0, coolUntil - now()),
    state: () => ({ limit, remaining, at }),
  };
}

/** One gate per key in this process, so every client for the key shares the count. */
const gates = new Map<string, RateGate>();
export function gateFor(keyId: string): RateGate {
  let g = gates.get(keyId);
  if (!g) {
    g = createRateGate();
    gates.set(keyId, g);
  }
  return g;
}
