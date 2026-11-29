import type { ReleaseCandidate } from '@daybreak/contracts';

export interface VersionDay {
  date: string;
  versions: { version: string; units: number }[];
}

/**
 * A version's release day is the first saved report day with units on it.
 * Versions already present on the first saved day started before the saved
 * history, so their true release day is unknown and they are left out.
 */
export function releasesFromReports(days: VersionDay[], limit = 12): ReleaseCandidate[] {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const firstDay = sorted[0]?.date;
  const seen = new Map<string, { firstSeen: string; count: number }>();
  for (const day of sorted)
    for (const { version, units } of day.versions) {
      if (units <= 0) continue;
      const known = seen.get(version);
      if (known) known.count += units;
      else seen.set(version, { firstSeen: day.date, count: units });
    }
  return [...seen]
    .filter(([, v]) => v.firstSeen !== firstDay)
    .sort(([a, x], [b, y]) => y.firstSeen.localeCompare(x.firstSeen) || b.localeCompare(a))
    .slice(0, limit)
    .map(([version, v]) => ({
      version,
      firstSeen: v.firstSeen,
      source: 'reports',
      count: v.count,
    }));
}
