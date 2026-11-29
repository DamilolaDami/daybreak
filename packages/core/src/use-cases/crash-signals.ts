import type { CrashSignal } from '@daybreak/contracts';

const DAY = 86_400_000;
/** A spike needs real volume, so a jump from 1 to 4 events isn't an alert. */
const MIN_SPIKE_EVENTS = 10;
const SPIKE_FACTOR = 3;

const median = (values: number[]) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[mid] ?? 0)
    : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
};

/**
 * Spike = the latest day's events vs the median of the 7 days before it
 * (spec: events_24h vs 7-day median). New = first seen in the last 24 hours.
 */
export function crashSignal(
  issue: { daily: number[]; firstSeen: number },
  now: number,
): { events24h: number; median7d: number; signal: CrashSignal } {
  const events24h = issue.daily.at(-1) ?? 0;
  const median7d = median(issue.daily.slice(-8, -1));
  const signal: CrashSignal =
    now - issue.firstSeen < DAY
      ? 'new'
      : events24h >= MIN_SPIKE_EVENTS && events24h >= SPIKE_FACTOR * Math.max(1, median7d)
        ? 'spike'
        : 'steady';
  return { events24h, median7d, signal };
}

const RANK: Record<CrashSignal, number> = { spike: 0, new: 1, regressed: 2, steady: 3 };

/** Spikes, then new issues, then the rest by today's volume. */
export function rankCrashes<T extends { signal: CrashSignal; events24h: number; lastSeen: number }>(
  issues: T[],
): T[] {
  return [...issues].sort(
    (a, b) =>
      RANK[a.signal] - RANK[b.signal] || b.events24h - a.events24h || b.lastSeen - a.lastSeen,
  );
}
