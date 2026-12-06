import type { CompetitorChange, CompetitorSnapshot } from '@daybreak/contracts';

/** The public listing fields competitor watch compares (from an App Store lookup). */
export interface CompetitorListing {
  id: string;
  name: string;
  version: string | null;
  rating: number | null;
  ratings: number;
  price: string | null;
  description: string;
  releaseNotes: string | null;
  screenshots: number;
}

/** A rating has to move this much (on 5) before it is news. */
const RATING_STEP = 0.1;

const trim = (s: string, n = 240) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** FNV-1a: small and stable, enough to notice that a description changed. */
export function textHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export const snapshotOf = (l: CompetitorListing, now: number): CompetitorSnapshot => ({
  id: l.id,
  name: l.name,
  version: l.version,
  rating: l.rating,
  ratings: l.ratings,
  price: l.price,
  descriptionHash: textHash(l.description.trim()),
  screenshots: l.screenshots,
  seenAt: now,
});

/**
 * What changed on a competitor's listing since the last look. The first look
 * only records a snapshot: nothing is news until there is something to compare.
 */
export function diffCompetitor(input: {
  appId: string;
  before: CompetitorSnapshot | null;
  now: CompetitorListing;
  at: number;
}): CompetitorChange[] {
  const { before: b, now: n } = input;
  if (!b) return [];
  const base = { appId: input.appId, competitorId: n.id, competitorName: n.name, at: input.at };
  const out: CompetitorChange[] = [];
  if (n.version && n.version !== b.version)
    out.push({
      ...base,
      kind: 'version',
      title: `${n.name} shipped ${n.version}`,
      detail: n.releaseNotes ? trim(n.releaseNotes) : 'No release notes.',
    });
  if (n.name !== b.name)
    out.push({
      ...base,
      kind: 'name',
      title: `${b.name} renamed itself`,
      detail: `${b.name} → ${n.name}`,
    });
  if (n.price !== b.price)
    out.push({
      ...base,
      kind: 'price',
      title: `${n.name} changed its price`,
      detail: `${b.price ?? 'none'} → ${n.price ?? 'none'}`,
    });
  if (n.rating !== null && b.rating !== null && Math.abs(n.rating - b.rating) >= RATING_STEP)
    out.push({
      ...base,
      kind: 'rating',
      title: `${n.name}’s rating ${n.rating > b.rating ? 'rose' : 'fell'} to ${n.rating.toFixed(1)}`,
      detail: `${b.rating.toFixed(2)} → ${n.rating.toFixed(2)} from ${n.ratings.toLocaleString('en-US')} ratings`,
    });
  const rewrote = textHash(n.description.trim()) !== b.descriptionHash;
  if (rewrote || n.screenshots !== b.screenshots)
    out.push({
      ...base,
      kind: 'listing',
      title: `${n.name} updated its listing`,
      detail: [
        rewrote ? 'New description' : null,
        n.screenshots !== b.screenshots ? `${b.screenshots} → ${n.screenshots} screenshots` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    });
  return out;
}
