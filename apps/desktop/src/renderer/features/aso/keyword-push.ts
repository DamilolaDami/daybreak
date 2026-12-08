import { LISTING_LIMITS } from '@daybreak/contracts';

/**
 * Drafting a listing change that targets one search term. App Store search
 * matches words from the name, subtitle and keyword field together, so a term
 * is covered once each of its words is in one of them. Words repeated across
 * fields are wasted characters, so every draft drops them from the keyword
 * field. No model involved: what we propose is plain set arithmetic the user
 * can check at a glance.
 */
export type ListingText = { name: string; subtitle: string; keywords: string };

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const entries = (keywords: string) =>
  keywords
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);

/** Keyword entries that a change drops: repeats of the name or subtitle, or duplicates. */
export function removedEntries(before: string, after: string): string[] {
  const kept = new Set(entries(after));
  return [...new Set(entries(before))].filter((e) => !kept.has(e));
}

/** The term's words that no indexed field has yet. */
export function missingWords(term: string, listing: ListingText): string[] {
  const have = new Set([
    ...words(listing.name),
    ...words(listing.subtitle),
    ...entries(listing.keywords).flatMap(words),
  ]);
  return [...new Set(words(term))].filter((w) => !have.has(w));
}

/**
 * The keyword field after a change: entries already covered by the name or
 * subtitle and duplicates removed, then `add` appended.
 */
export function keywordField(listing: ListingText, add: string[] = []): string {
  const titled = new Set([...words(listing.name), ...words(listing.subtitle)]);
  const kept: string[] = [];
  for (const e of [...entries(listing.keywords), ...add]) {
    const ws = words(e);
    if (ws.length === 0 || ws.every((w) => titled.has(w)) || kept.includes(e)) continue;
    kept.push(e);
  }
  return kept.join(',');
}

export type PushDraft =
  | { kind: 'covered' }
  | {
      kind: 'keywords';
      missing: string[];
      after: string;
      fits: boolean;
    };

/** The quickest change: add the missing words to the keyword field. */
export function draftKeywords(term: string, listing: ListingText): PushDraft {
  const missing = missingWords(term, listing);
  if (missing.length === 0) return { kind: 'covered' };
  const after = keywordField(listing, missing);
  return { kind: 'keywords', missing, after, fits: after.length <= LISTING_LIMITS.keywords };
}

/**
 * A subtitle the user wrote: whether it carries the whole term, and the
 * keyword field with what the subtitle now covers taken out (freeing room).
 */
export function draftSubtitle(term: string, listing: ListingText, subtitle: string) {
  const next = { ...listing, subtitle: subtitle.trim() };
  return {
    subtitle: next.subtitle,
    tooLong: next.subtitle.length > LISTING_LIMITS.subtitle,
    carriesTerm: missingWords(term, { ...next, keywords: '' }).length === 0,
    keywords: keywordField(next),
  };
}
