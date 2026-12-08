import type {
  AsoFunnel,
  AsoImpact,
  AsoInsights,
  AsoKeywords,
  AsoOverview,
} from '@daybreak/contracts';
import { change, compact, rate, zoneOf } from './parts';

/**
 * The Search & ASO page is four questions, asked in this order. Each
 * chapter's heading id is what the section bar and "Start here" jump to.
 */
export const CHAPTERS = [
  { id: 'aso-funnel', label: 'Traffic', question: 'Are people finding you?' },
  { id: 'aso-keywords', label: 'Search ranks', question: 'Where do you show up in search?' },
  { id: 'aso-audit', label: 'Your listing', question: 'What should you change?' },
  { id: 'aso-impact', label: 'Changes', question: 'Did your changes work?' },
] as const;

export type ChapterId = (typeof CHAPTERS)[number]['id'];
export interface Answer {
  tone: 'good' | 'bad' | 'neutral';
  text: string;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * One plain sentence under each question, from data the page already
 * loaded. A chapter whose data hasn't arrived gets no answer, not a guess.
 */
export function answers(input: {
  name: string;
  days: number;
  funnel: AsoFunnel | undefined;
  keywords: AsoKeywords | undefined;
  insights: AsoInsights | undefined;
  impact: AsoImpact | undefined;
}): Partial<Record<ChapterId, Answer>> {
  const { name, days, funnel: f, keywords: k, insights: i, impact } = input;
  const out: Partial<Record<ChapterId, Answer>> = {};

  if (f) {
    if (f.setup === 'ready') {
      const d = change(f.totals.impressions, f.previous.impressions);
      const trend =
        d === null
          ? ''
          : Math.abs(d) < 5
            ? `, about the same as the ${days} days before`
            : `, ${Math.abs(d)}% ${d > 0 ? 'more' : 'fewer'} than the ${days} days before`;
      out['aso-funnel'] = {
        tone: d === null || Math.abs(d) < 5 ? 'neutral' : d > 0 ? 'good' : 'bad',
        text: `${name} showed up ${compact(f.totals.impressions)} times in the last ${days} days${trend}. ${rate(f.totals.gets, f.totals.pageViews)} of visitors downloaded.`,
      };
    } else
      out['aso-funnel'] = {
        tone: 'neutral',
        text:
          f.setup === 'needs_asc'
            ? 'Connect App Store Connect to see how many people find you.'
            : f.setup === 'off'
              ? 'Turn on App Store analytics to see how many people find you.'
              : 'Apple is preparing your first reports; they usually arrive in 1–2 days.',
      };
  }

  if (k) {
    const checked = k.keywords.filter((r) => r.checkedOn !== null);
    if (k.keywords.length === 0)
      out['aso-keywords'] = {
        tone: 'neutral',
        text: 'You’re not tracking any search terms yet. Add the words people would type.',
      };
    else if (checked.length > 0) {
      const top = checked.filter((r) => zoneOf(r.rank) === 'top').length;
      const close = checked.filter((r) => zoneOf(r.rank) === 'close').length;
      out['aso-keywords'] = {
        tone: top > 0 ? 'good' : 'neutral',
        text:
          `${top} of ${checked.length} ${plural(checked.length, 'term is', 'terms are')} in the top 10` +
          (close > 0 ? `, and ${close} more ${plural(close, 'is', 'are')} close (11–30).` : '.'),
      };
    }
  }

  if (i?.audit) {
    const fixes = i.audit.findings.filter((x) => x.severity === 'fix');
    const ideas = i.ideas.filter((x) => x.source !== 'starter' && !x.tracked).length;
    const more = ideas > 0 ? ` ${ideas} new search ${plural(ideas, 'term', 'terms')} to try.` : '';
    const first = fixes[0];
    out['aso-audit'] = first
      ? {
          tone: 'bad',
          text: `${fixes.length === 1 ? 'One fix' : `${fixes.length} fixes`}: ${lower(first.title)}.${more}`,
        }
      : { tone: 'good', text: `Nothing in your listing is wasting search space.${more}` };
  }

  if (impact) {
    const c = impact.changes[0];
    if (!c)
      out['aso-impact'] = {
        tone: 'neutral',
        text: 'Nothing applied in the last 90 days yet.',
      };
    else {
      // The newest change is often too new to judge; then also report the
      // latest one that can be, so the answer is never just "wait".
      const judged = impact.changes.find((x) => ['better', 'worse', 'flat'].includes(x.verdict));
      const said = (x: typeof c) => {
        const gets = x.metrics.find((m) => m.key === 'gets')?.change ?? null;
        const pct = gets === null ? '' : ` ${Math.round(Math.abs(gets) * 100)}%`;
        return x.verdict === 'better'
          ? { tone: 'good' as const, text: `downloads are up${pct} since “${x.title}”` }
          : x.verdict === 'worse'
            ? { tone: 'bad' as const, text: `downloads are down${pct} since “${x.title}”` }
            : { tone: 'neutral' as const, text: `downloads are about the same since “${x.title}”` };
      };
      const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
      if (c.verdict === 'better' || c.verdict === 'worse' || c.verdict === 'flat') {
        const r = said(c);
        out['aso-impact'] = { tone: r.tone, text: `${cap(r.text)}.` };
      } else {
        const wait =
          c.verdict === 'too_early'
            ? `“${c.title}” is too new to judge`
            : `There isn’t enough data yet to judge “${c.title}”`;
        const r = judged && judged !== c ? said(judged) : null;
        out['aso-impact'] = r
          ? { tone: r.tone, text: `${wait}; ${r.text}.` }
          : { tone: 'neutral', text: `${wait} yet.` };
      }
    }
  }
  return out;
}

/**
 * The overview's one-sentence answer across every app: total reach and how
 * it moved, the app growing fastest, and any app whose downloads fell.
 */
export function overviewAnswer(o: AsoOverview): Answer | null {
  const ready = o.apps.filter((a) => a.setup === 'ready');
  if (ready.length === 0) return null;
  const sum = (k: 'impressions' | 'gets', p: 'totals' | 'previous') =>
    ready.reduce((n, a) => n + a[p][k], 0);
  const d = change(sum('impressions', 'totals'), sum('impressions', 'previous'));
  const trend =
    d === null
      ? ''
      : Math.abs(d) < 5
        ? ', about the same as the 30 days before'
        : `, ${Math.abs(d)}% ${d > 0 ? 'more' : 'fewer'} than the 30 days before`;
  const growth = ready
    .map((a) => ({ name: a.name, g: change(a.totals.gets, a.previous.gets) }))
    .filter((x): x is { name: string; g: number } => x.g !== null);
  const best = [...growth].sort((a, b) => b.g - a.g)[0];
  const worst = [...growth].sort((a, b) => a.g - b.g)[0];
  const lead =
    ready.length === 1
      ? `${ready[0]?.name ?? 'Your app'} showed up`
      : `Your ${ready.length} apps showed up`;
  let text = `${lead} ${compact(sum('impressions', 'totals'))} times in the last 30 days${trend}.`;
  if (ready.length > 1 && best && best.g >= 5)
    text += ` ${best.name} grew most: downloads up ${best.g}%.`;
  const falling = worst && worst.g <= -5 ? worst : null;
  if (falling) text += ` ${falling.name} needs a look: downloads down ${Math.abs(falling.g)}%.`;
  return {
    tone: falling ? 'bad' : d !== null && d >= 5 ? 'good' : 'neutral',
    text,
  };
}
