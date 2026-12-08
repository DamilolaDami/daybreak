import type {
  AsoAlert,
  AuditFinding,
  KeywordIdea,
  ListingAudit,
  RankedApp,
} from '@daybreak/contracts';

/** Apple's character limits for the fields the App Store search index reads. */
export const LIMITS = { name: 30, subtitle: 30, keywords: 100 } as const;

const STOP = new Set(
  "the and for with your you app apps that this are not but all can has have from get out our one use new free best more most very just like into what when will was its it’s it's than then them they too also any how why who".split(
    ' ',
  ),
);

/** Lowercase words of 3+ letters, ignoring filler words. */
export function words(text: string | null | undefined): string[] {
  return (text ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

export interface AuditInput {
  name: string | null;
  subtitle: string | null;
  keywords: string | null;
  promotionalText: string | null;
  /** Screenshots per device set, e.g. [{ label: 'iPhone 6.9″', count: 4 }]. */
  screenshots: { label: string; count: number }[];
  version: 'live' | 'next' | null;
  /** A version is being prepared, so keywords can change now. */
  editable: boolean;
}

/**
 * Check the listing against how App Store search works: title, subtitle and
 * keyword field are indexed together, so empty characters and repeated
 * words are wasted ranking room. Facts only; it never guesses volumes.
 */
export function auditListing(input: AuditInput): ListingAudit {
  const f: AuditFinding[] = [];
  const name = input.name ?? '';
  const subtitle = input.subtitle ?? '';
  const raw = input.keywords ?? '';
  const terms = raw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  if (name.length < LIMITS.name - 8)
    f.push({
      id: 'name-room',
      severity: 'improve',
      field: 'name',
      title: `The name uses ${name.length} of ${LIMITS.name} characters`,
      detail:
        'The name carries the most search weight. A short descriptor after the brand (“Brand: what it does”) can rank for a core term.',
    });
  if (!subtitle)
    f.push({
      id: 'subtitle-missing',
      severity: 'fix',
      field: 'subtitle',
      title: 'No subtitle',
      detail:
        'Search reads the subtitle, and it shows under your name. Use it for your second most important phrase.',
    });
  else if (subtitle.length < LIMITS.subtitle - 8)
    f.push({
      id: 'subtitle-room',
      severity: 'improve',
      field: 'subtitle',
      title: `The subtitle uses ${subtitle.length} of ${LIMITS.subtitle} characters`,
      detail: 'Spare characters here are free ranking room for another term.',
    });

  // Wasted characters in the keyword field.
  const indexed = new Set([...words(name), ...words(subtitle)]);
  const seen = new Set<string>();
  const kept: string[] = [];
  const repeatedFromTitle: string[] = [];
  const duplicates: string[] = [];
  const marked: ListingAudit['terms'] = [];
  for (const t of terms) {
    const low = t.toLowerCase();
    const ws = words(low);
    if (ws.length > 0 && ws.every((w) => indexed.has(w))) {
      repeatedFromTitle.push(t);
      marked.push({ term: t, waste: 'in_name' });
      continue;
    }
    if (seen.has(low)) {
      duplicates.push(t);
      marked.push({ term: t, waste: 'duplicate' });
      continue;
    }
    seen.add(low);
    kept.push(t);
    marked.push({ term: t, waste: null });
  }
  const spaces = /,\s+/.test(raw);
  const cleaned = kept.join(',');
  if (!raw)
    f.push({
      id: 'keywords-missing',
      severity: 'fix',
      field: 'keywords',
      title: 'The keyword field is empty',
      detail: `Apple gives you ${LIMITS.keywords} hidden characters of search terms. Fill them with words that aren’t already in the name or subtitle.`,
    });
  if (spaces)
    f.push({
      id: 'keywords-spaces',
      severity: 'fix',
      field: 'keywords',
      title: 'Spaces after commas',
      detail: 'Apple splits on commas, so spaces after them only use up characters.',
    });
  if (repeatedFromTitle.length)
    f.push({
      id: 'keywords-repeat-title',
      severity: 'fix',
      field: 'keywords',
      title: `${repeatedFromTitle.length} keyword${repeatedFromTitle.length === 1 ? ' is' : 's are'} already in the name or subtitle`,
      detail: `${repeatedFromTitle.map((t) => `“${t}”`).join(', ')}: search already reads these from your name or subtitle, so repeating them wastes characters.`,
    });
  if (duplicates.length)
    f.push({
      id: 'keywords-duplicates',
      severity: 'fix',
      field: 'keywords',
      title: 'Repeated keywords',
      detail: `${duplicates.map((t) => `“${t}”`).join(', ')} appear more than once.`,
    });
  if (terms.some((t) => /\bapps?\b/i.test(t)))
    f.push({
      id: 'keywords-app',
      severity: 'improve',
      field: 'keywords',
      title: '“app” in the keyword field',
      detail: 'Every listing is an app; the word rarely helps you rank.',
    });
  if (raw && cleaned.length < LIMITS.keywords - 10)
    f.push({
      id: 'keywords-room',
      severity: 'improve',
      field: 'keywords',
      title: `${LIMITS.keywords - cleaned.length} keyword characters free`,
      detail:
        'Add more single words (not phrases): Apple combines words across the name, subtitle and keywords.',
    });

  if (!input.promotionalText)
    f.push({
      id: 'promo-missing',
      severity: 'improve',
      field: 'promotionalText',
      title: 'No promotional text',
      detail:
        'Search doesn’t read it, but it’s the first line on your page and can change any time without a review.',
    });

  const shots = input.screenshots;
  const most = Math.max(0, ...shots.map((s) => s.count));
  if (shots.length === 0)
    f.push({
      id: 'shots-missing',
      severity: 'fix',
      field: 'screenshots',
      title: 'No screenshots found',
      detail: 'Screenshots are what most people decide on.',
    });
  else if (most < 3)
    f.push({
      id: 'shots-few',
      severity: 'fix',
      field: 'screenshots',
      title: `Only ${most} screenshot${most === 1 ? '' : 's'}`,
      detail: 'Search results show the first three. Fill them so your app takes the whole row.',
    });
  else if (most < 6)
    f.push({
      id: 'shots-room',
      severity: 'improve',
      field: 'screenshots',
      title: `${most} of 10 screenshots used`,
      detail:
        'More screenshots let you show more reasons to download; the first three still matter most.',
    });

  if (f.length === 0)
    f.push({
      id: 'all-good',
      severity: 'ok',
      field: 'keywords',
      title: 'Nothing wasted',
      detail: 'Name, subtitle and keywords use their room without repeating each other.',
    });

  const rank = { fix: 0, improve: 1, ok: 2 } as const;
  return {
    version: input.version,
    findings: f.sort((a, b) => rank[a.severity] - rank[b.severity]),
    usage: { name: name.length, subtitle: subtitle.length, keywords: raw.length },
    terms: marked,
    cleanedKeywords: raw && cleaned !== raw ? cleaned : null,
    canApply: input.editable,
  };
}

/**
 * Search terms worth trying: tracked terms just off page one, words that
 * competitors above you put in their names, and words your own reviewers
 * use. Anything already in the listing or tracked is left out.
 */
/**
 * First terms to track, for someone new to ASO: the words the listing
 * already aims at. Your brand (do people searching for you find you?), the
 * descriptor after it in the name, the subtitle's phrases and the keyword
 * field's terms. Tracking them shows where you stand before changing anything.
 */
export function starterTerms(l: {
  name: string | null;
  subtitle: string | null;
  keywords: string | null;
}): { term: string; why: string }[] {
  const out = new Map<string, string>();
  const add = (raw: string, why: string) => {
    const t = raw
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s'’]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const n = t.split(' ').length;
    if (t.length < 3 || n > 4 || words(t).length === 0 || out.has(t)) return;
    out.set(t, why);
  };
  const [brand, ...rest] = (l.name ?? '').split(/\s*[:|–—-]\s+|\s*:\s*/);
  if (brand) add(brand, 'Your app’s name. People searching for it should find you first.');
  for (const part of rest)
    add(part, 'The words after your brand in the name: the search term your title aims at.');
  for (const part of (l.subtitle ?? '').split(/,|&|\band\b|\s[-–—]\s/i))
    add(part, 'From your subtitle, which App Store search reads too.');
  for (const term of (l.keywords ?? '').split(',').slice(0, 8))
    add(term, 'Already in your keyword field. Tracking it shows whether it’s earning its place.');
  return [...out].slice(0, 8).map(([term, why]) => ({ term, why }));
}

export function keywordIdeas(input: {
  tracked: { keyword: string; rank: number | null }[];
  /** Top results for each tracked term (from the latest check). */
  tops: RankedApp[][];
  ascAppId: string | null;
  reviews: string[];
  listingText: string;
  /** Starter terms from the listing, offered while fewer than 5 terms are tracked. */
  starter?: { term: string; why: string }[];
}): KeywordIdea[] {
  const have = new Set(words(input.listingText));
  const trackedSet = new Set(input.tracked.map((t) => t.keyword.toLowerCase()));
  const ideas: KeywordIdea[] = [];
  if (input.tracked.length < 5)
    for (const s of input.starter ?? [])
      if (!trackedSet.has(s.term))
        ideas.push({ term: s.term, source: 'starter', why: s.why, rank: null, tracked: false });

  for (const t of input.tracked
    .filter((x) => x.rank !== null && x.rank > 10 && x.rank <= 30)
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)))
    ideas.push({
      term: t.keyword,
      source: 'near_miss',
      why: `You’re #${t.rank}, just off the first screen of results. Put it in the name or subtitle to push it up.`,
      rank: t.rank,
      tracked: true,
    });

  const fresh = (w: string) => !have.has(w) && !trackedSet.has(w);
  const count = (lists: string[][]) => {
    const m = new Map<string, number>();
    for (const list of lists)
      for (const w of new Set(list)) if (fresh(w)) m.set(w, (m.get(w) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };

  const others = input.tops.flat().filter((a) => a.id !== input.ascAppId);
  const unique = [...new Map(others.map((a) => [a.id, a])).values()];
  for (const [w, n] of count(unique.map((a) => words(a.name)))
    .filter(([, n]) => n >= 2)
    .slice(0, 8)) {
    const by = unique
      .filter((a) => words(a.name).includes(w))
      .slice(0, 2)
      .map((a) => a.name);
    ideas.push({
      term: w,
      source: 'competitors',
      why: `${n} apps ranking above you use it in their name, like ${by.join(' and ')}.`,
      rank: null,
      tracked: false,
    });
  }

  for (const [w, n] of count(input.reviews.map(words))
    .filter(([, n]) => n >= 3)
    .slice(0, 8))
    ideas.push({
      term: w,
      source: 'reviews',
      why: `${n} of your reviews use this word. It’s how customers describe the app.`,
      rank: null,
      tracked: false,
    });
  return ideas;
}

/**
 * What's worth a line in the morning brief: a tracked term that fell 5+
 * places in a week (or off the chart), or Get taps per page view down by a
 * third for a source with real traffic. At most one per app, the worst.
 */
export function asoAlerts(input: {
  apps: { id: string; name: string }[];
  keywords: { appId: string; keyword: string; rank: number | null; change: number | null }[];
  conversion: {
    appId: string;
    source: string;
    pageViews: number;
    gets: number;
    prevPageViews: number;
    prevGets: number;
  }[];
}): AsoAlert[] {
  const out: AsoAlert[] = [];
  const name = (id: string) => input.apps.find((a) => a.id === id)?.name ?? 'your app';
  for (const k of input.keywords) {
    if (k.change === null || k.change > -5) continue;
    out.push({
      appId: k.appId,
      kind: 'rank_drop',
      title:
        k.rank === null
          ? `“${k.keyword}” fell out of search for ${name(k.appId)}`
          : `“${k.keyword}” dropped ${-k.change} places for ${name(k.appId)}`,
      why:
        k.rank === null
          ? 'It’s no longer in the top 200 results. Check whether a competitor or a listing change pushed it out.'
          : `Now #${k.rank}. Worth checking what changed in the results above you.`,
      severity: Math.min(50, -k.change),
    });
  }
  for (const c of input.conversion) {
    if (c.pageViews < 50 || c.prevPageViews < 50 || c.prevGets === 0) continue;
    const now = c.gets / c.pageViews;
    const before = c.prevGets / c.prevPageViews;
    const drop = (before - now) / before;
    if (drop < 0.3) continue;
    out.push({
      appId: c.appId,
      kind: 'conversion_drop',
      title: `Fewer people download ${name(c.appId)} from ${c.source}`,
      why: `${(now * 100).toFixed(1)}% of page views became Get taps this week, down from ${(before * 100).toFixed(1)}%. Look at what changed on the page.`,
      severity: Math.round(drop * 100),
    });
  }
  const worst = new Map<string, AsoAlert>();
  for (const a of out) if ((worst.get(a.appId)?.severity ?? -1) < a.severity) worst.set(a.appId, a);
  return [...worst.values()].sort((a, b) => b.severity - a.severity);
}
