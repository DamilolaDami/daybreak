import { z } from 'zod';
import { RankedAppSchema, type AsoAlert, type CompetitorChange } from '@daybreak/contracts';
import type { RankRowIn } from './aso';

const TopSchema = z.array(RankedAppSchema);
const DAY = 86_400_000;
/** Off the chart counts as 201, so falling out of the top 200 is a big move. */
const pos = (r: number | null) => r ?? 201;

export interface RankMove {
  keyword: string;
  rank: number | null;
  /** Where it was a week ago (null: not ranked); undefined when there's no row that old. */
  was: number | null | undefined;
  /** Places gained this week (negative: lost); null without a week-old row. */
  change: number | null;
  /** Places gained since the day before (negative: lost); null without one. */
  dayChange: number | null;
  /** Apps now above you that weren't a week ago. Only knowable inside the top 10. */
  passedBy: { id: string; name: string }[];
}

const shiftDay = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/**
 * How one tracked term moved, from its saved daily rows: this week, since
 * yesterday, and who moved above you (from the saved top 10 of each day).
 */
export function rankMove(rows: RankRowIn[], keyword: string, me: string | null): RankMove {
  const mine = rows
    .filter((r) => r.keyword === keyword)
    .sort((a, b) => a.date.localeCompare(b.date));
  const last = mine.at(-1);
  const prev = mine.at(-2);
  const week = last ? mine.filter((r) => r.date <= shiftDay(last.date, -7)).at(-1) : undefined;
  const rank = last?.rank ?? null;
  const passedBy: RankMove['passedBy'] = [];
  if (last && week) {
    const now = TopSchema.safeParse(last.raw).data ?? [];
    const before = TopSchema.safeParse(week.raw).data ?? [];
    const was = pos(week.rank);
    for (const [i, a] of now.entries()) {
      if (a.id === me || i + 1 >= pos(rank)) continue;
      const then = before.findIndex((b) => b.id === a.id);
      // Below you then (or outside a top 10 you were in), above you now.
      if ((then === -1 && was <= 10) || (then !== -1 && then + 1 > was))
        passedBy.push({ id: a.id, name: a.name });
    }
  }
  return {
    keyword,
    rank,
    was: week ? week.rank : undefined,
    change: last && week ? pos(week.rank) - pos(rank) : null,
    dayChange:
      last && prev && prev.date === shiftDay(last.date, -1) ? pos(prev.rank) - pos(rank) : null,
    passedBy,
  };
}

const where = (r: number | null) => (r === null ? 'outside the top 200' : `#${r}`);
const weekday = (ms: number) =>
  new Date(ms).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' });
const names = (list: string[]) =>
  list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;

/** "shipped 5.2", "updated its listing": what a rival did, without repeating its name. */
function didWhat(c: CompetitorChange): string {
  const rest = c.title.startsWith(c.competitorName) ? c.title.slice(c.competitorName.length) : '';
  if (c.kind === 'rating') return rest.replace(/^’s /, 'its ').trim() || 'saw its rating move';
  if (c.kind === 'name') return 'renamed itself';
  return rest.trim() || 'changed its listing';
}

/** Why a term fell, in one or two sentences, from who passed you and what they changed. */
function cause(m: RankMove, rivals: CompetitorChange[], since: number): string {
  const passers = m.passedBy.slice(0, 3);
  const acted = passers.flatMap((p) => {
    const c = rivals
      .filter((r) => r.competitorId === p.id && r.at >= since)
      .sort((a, b) => b.at - a.at)[0];
    return c ? [`${p.name} ${didWhat(c)} on ${weekday(c.at)}`] : [];
  });
  if (acted.length)
    return `${names(acted)}. ${acted.length === 1 ? 'It now ranks' : 'They now rank'} above you.`;
  if (passers.length)
    return `${names(passers.map((p) => p.name))} moved above you. Open the term to see the new top 10.`;
  return 'No app in the top 10 moved past you, so it may be your own listing or Apple re-ranking. Open the term to see who’s above you.';
}

/** A term is news once it falls 5+ places in a week, or 10+ overnight. */
const fell = (m: RankMove) => (m.change ?? 0) <= -5 || (m.dayChange ?? 0) <= -10;
const drop = (m: RankMove) => Math.max(-(m.change ?? 0), -(m.dayChange ?? 0));

/**
 * What's worth a line in the morning brief: tracked terms that fell, with
 * who passed you and what they changed, or Get taps per page view down by a
 * third for a source with real traffic. At most one per app, the worst.
 */
export function asoAlerts(input: {
  apps: { id: string; name: string }[];
  moves: (RankMove & { appId: string })[];
  conversion: {
    appId: string;
    source: string;
    pageViews: number;
    gets: number;
    prevPageViews: number;
    prevGets: number;
  }[];
  /** Competitor watch's log; only the last two weeks matter. */
  rivalChanges?: CompetitorChange[];
  now?: number;
}): AsoAlert[] {
  const out: AsoAlert[] = [];
  const name = (id: string) => input.apps.find((a) => a.id === id)?.name ?? 'your app';
  const since = (input.now ?? Date.now()) - 14 * DAY;
  const byApp = new Map<string, (RankMove & { appId: string })[]>();
  for (const m of input.moves.filter(fell)) byApp.set(m.appId, [...(byApp.get(m.appId) ?? []), m]);
  for (const [appId, list] of byApp) {
    const [worst, ...others] = [...list].sort((a, b) => drop(b) - drop(a));
    if (!worst) continue;
    const overnight =
      -(worst.dayChange ?? 0) >= 10 && -(worst.dayChange ?? 0) >= -(worst.change ?? 0);
    const from = overnight ? undefined : worst.was;
    const title =
      worst.rank === null
        ? `“${worst.keyword}” fell out of search for ${name(appId)}`
        : from !== undefined && from !== null
          ? `“${worst.keyword}” fell from #${from} to #${worst.rank} for ${name(appId)}`
          : `“${worst.keyword}” dropped ${drop(worst)} places ${overnight ? 'overnight ' : ''}for ${name(appId)}`;
    const also = others.length
      ? ` Also down: ${others
          .slice(0, 2)
          .map((o) => `“${o.keyword}” (${where(o.rank)})`)
          .join(', ')}${others.length > 2 ? ` and ${others.length - 2} more` : ''}.`
      : '';
    out.push({
      appId,
      kind: 'rank_drop',
      title,
      why: `${cause(
        worst,
        (input.rivalChanges ?? []).filter((c) => c.appId === appId),
        since,
      )}${also}`,
      severity: Math.min(50, drop(worst)) + Math.min(10, others.length * 3),
    });
  }
  for (const c of input.conversion) {
    if (c.pageViews < 50 || c.prevPageViews < 50 || c.prevGets === 0) continue;
    const now = c.gets / c.pageViews;
    const before = c.prevGets / c.prevPageViews;
    const d = (before - now) / before;
    if (d < 0.3) continue;
    out.push({
      appId: c.appId,
      kind: 'conversion_drop',
      title: `Fewer people download ${name(c.appId)} from ${c.source}`,
      why: `${(now * 100).toFixed(1)}% of page views became Get taps this week, down from ${(before * 100).toFixed(1)}%. Look at what changed on the page.`,
      severity: Math.round(d * 100),
    });
  }
  const worst = new Map<string, AsoAlert>();
  for (const a of out) if ((worst.get(a.appId)?.severity ?? -1) < a.severity) worst.set(a.appId, a);
  return [...worst.values()].sort((a, b) => b.severity - a.severity);
}
