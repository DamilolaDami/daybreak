import type {
  BriefApp,
  BriefRules,
  BriefTask,
  DailyBrief,
  PlanSummary,
  Review,
  SalesDay,
  StoreRejection,
  AsoAlert,
  CompetitorChange,
} from '@daybreak/contracts';

export interface BriefInput {
  apps: { id: string; name: string }[];
  /** Reviews written since `since` (any status). */
  recent: Review[];
  /** Reviews still waiting for a reply (status "new"). */
  waiting: Review[];
  plans: PlanSummary[];
  /** App Store days per app, oldest first (about two weeks). */
  sales: { appId: string; days: SalesDay[] }[];
  /** Unresolved crashes that are spiking or new (Sentry). */
  crashes?: {
    appId: string;
    title: string;
    signal: 'spike' | 'new' | 'regressed' | 'steady';
    events24h: number;
    median7d: number;
    release: string | null;
  }[];
  /** Search terms that fell, or conversion that dropped (see asoAlerts). */
  asoAlerts?: AsoAlert[];
  /** What competitors changed on their listings (see diffCompetitor). */
  competitorChanges?: CompetitorChange[];
  /** App Store versions Apple rejected that are still waiting on the user. */
  rejections?: StoreRejection[];
  /** Apps that can't sync sales yet, and why. */
  setup: { appId: string | null; title: string; why: string }[];
  since: number;
}

const words = (r: Review) =>
  `${r.title ?? ''} ${r.body}`.trim().split(/\s+/).filter(Boolean).length;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const snippet = (r: Review, n = 90) => {
  const t = (r.title ? `${r.title}: ${r.body}` : r.body).replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
  });

function downloadsOf(days: SalesDay[]) {
  const have = days.filter((d) => d.metrics);
  const last = have.at(-1);
  if (!last?.metrics) return null;
  const before = have.slice(-8, -1);
  const average = before.length
    ? before.reduce((n, d) => n + (d.metrics?.firstTimeDownloads ?? 0), 0) / before.length
    : 0;
  return { latest: last.metrics.firstTimeDownloads, average, date: last.date };
}

/**
 * The morning brief, written from facts only: no model, no guesses. Tasks are
 * ranked by what costs the most to leave alone; mute rules are applied first.
 */
export function composeBrief(input: BriefInput, rules: BriefRules, now: number): DailyBrief {
  const muted = new Set(rules.mutedApps.filter((m) => m.until > now).map((m) => m.appId));
  const apps = input.apps.filter((a) => !muted.has(a.id));
  const live = new Set(apps.map((a) => a.id));
  const short = (r: Review) => rules.minReviewWords > 0 && words(r) < rules.minReviewWords;
  const shortCount = input.waiting.filter((r) => live.has(r.appId) && short(r)).length;
  const waiting = input.waiting.filter((r) => live.has(r.appId) && !short(r));
  const recent = input.recent.filter((r) => live.has(r.appId) && !short(r));
  const name = (id: string) => input.apps.find((a) => a.id === id)?.name ?? 'your app';

  const tasks: BriefTask[] = [];
  // A rejection blocks a release outright, so it outranks everything else.
  for (const r of input.rejections ?? []) {
    if (!live.has(r.appId)) continue;
    tasks.push({
      id: `rejected:${r.versionId}`,
      kind: 'rejection',
      title: `Apple rejected ${name(r.appId)} ${r.versionString}`,
      why:
        r.state === 'METADATA_REJECTED'
          ? 'App Review flagged the listing, not the build. Fix the metadata and resubmit; no new build needed.'
          : r.state === 'INVALID_BINARY'
            ? 'Apple couldn’t accept the uploaded build. Upload a new one and resubmit.'
            : 'App Review sent notes in App Store Connect. Read them, fix the issue and resubmit.',
      action: 'See builds',
      appId: r.appId,
      target: { type: 'app', appId: r.appId, tab: 'builds' },
      score: 200,
    });
  }
  for (const p of input.plans) {
    if (!live.has(p.appId)) continue;
    if (p.status === 'failed' || p.status === 'partial')
      tasks.push({
        id: `plan-fail:${p.id}`,
        kind: 'failed_plan',
        title: `Finish “${p.title}”`,
        why: 'A step didn’t go through. Fix it or skip it, then retry.',
        action: 'Open plan',
        appId: p.appId,
        target: { type: 'plan', planId: p.id },
        score: 100,
      });
    else if (p.status === 'draft')
      tasks.push({
        id: `plan:${p.id}`,
        kind: 'plan',
        title: `Review “${p.title}”`,
        why: 'The agent drafted it; nothing changes until you approve.',
        action: 'Review plan',
        appId: p.appId,
        target: { type: 'plan', planId: p.id },
        score: 60,
      });
  }
  for (const a of apps) {
    const mine = waiting.filter((r) => r.appId === a.id).sort((x, y) => y.createdAt - x.createdAt);
    const unhappy = mine.filter((r) => r.rating <= 2);
    const happy = mine.filter((r) => r.rating >= 3);
    const worst = unhappy[0];
    if (worst)
      tasks.push({
        id: `unhappy:${a.id}`,
        kind: 'unhappy_reviews',
        title: `Answer ${plural(unhappy.length, 'unhappy review')} on ${a.name}`,
        why: `“${snippet(worst)}”`,
        action: 'Reply',
        appId: a.id,
        target: { type: 'reviews', appId: a.id },
        score: 80 + unhappy.length,
      });
    if (happy.length)
      tasks.push({
        id: `happy:${a.id}`,
        kind: 'reviews',
        title: `Thank ${plural(happy.length, 'happy reviewer')} on ${a.name}`,
        why: 'A short, personal reply turns fans into regulars.',
        action: 'Reply',
        appId: a.id,
        target: { type: 'reviews', appId: a.id },
        score: 20 + Math.min(happy.length, 9),
      });
    const hot = (input.crashes ?? [])
      .filter((c) => c.appId === a.id && c.signal !== 'steady')
      .sort(
        (x, y) =>
          (x.signal === 'spike' ? 0 : 1) - (y.signal === 'spike' ? 0 : 1) ||
          y.events24h - x.events24h,
      );
    const crash = hot[0];
    if (crash) {
      const spike = crash.signal === 'spike';
      const name = crash.title.length > 70 ? `${crash.title.slice(0, 69)}…` : crash.title;
      tasks.push({
        id: `crash:${a.id}`,
        kind: 'crash',
        title: spike
          ? `A crash is spiking in ${a.name}`
          : `${hot.length > 1 ? plural(hot.length, 'new crash', 'new crashes') : 'A new crash'} in ${a.name}`,
        why: `“${name}”: ${plural(crash.events24h, 'event')} today${spike ? `, usually about ${crash.median7d}` : ''}${crash.release ? `. First seen in ${crash.release}` : ''}.`,
        action: 'See crash',
        appId: a.id,
        target: { type: 'crashes', appId: a.id },
        score: spike ? 90 + Math.min(9, Math.floor(crash.events24h / 25)) : 70,
      });
    }
    const dl = downloadsOf(input.sales.find((s) => s.appId === a.id)?.days ?? []);
    if (dl && dl.average >= 3 && dl.latest < dl.average * 0.5)
      tasks.push({
        id: `drop:${a.id}`,
        kind: 'downloads_drop',
        title: `Downloads dipped for ${a.name}`,
        why: `${dl.latest} on ${day(dl.date)}, against about ${Math.round(dl.average)} a day before. Worth a look at the listing.`,
        action: 'See sales',
        appId: a.id,
        target: { type: 'app', appId: a.id, tab: 'sales' },
        score: 50,
      });
  }
  for (const a of input.asoAlerts ?? []) {
    if (!live.has(a.appId)) continue;
    tasks.push({
      id: `aso:${a.appId}:${a.kind}`,
      kind: 'aso',
      title: a.title,
      why: a.why,
      action: 'See search',
      appId: a.appId,
      target: { type: 'app', appId: a.appId, tab: 'aso' },
      // Below crashes and unhappy reviews, above a plain downloads dip.
      score: 45 + Math.min(20, Math.round(a.severity / 4)),
    });
  }
  // Competitor news is context, not work: one quiet task per app, below everything else.
  const rivals = new Map<string, CompetitorChange[]>();
  for (const c of input.competitorChanges ?? []) {
    if (!live.has(c.appId) || c.at < input.since) continue;
    rivals.set(c.appId, [...(rivals.get(c.appId) ?? []), c]);
  }
  const KIND_ORDER = ['version', 'price', 'name', 'rating', 'listing'];
  for (const [appId, list] of rivals) {
    const sorted = [...list].sort(
      (a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
    );
    const lead = sorted[0];
    if (!lead) continue;
    const rest = sorted.slice(1).map((c) => c.title);
    tasks.push({
      id: `competitor:${appId}:${lead.competitorId}:${lead.kind}`,
      kind: 'competitor',
      title: lead.title,
      why: rest.length
        ? `Also: ${rest.slice(0, 2).join('; ')}${rest.length > 2 ? ` and ${plural(rest.length - 2, 'more change')}` : ''}.`
        : lead.detail,
      action: 'Compare listings',
      appId,
      target: { type: 'app', appId, tab: 'aso' },
      score: 20 + Math.min(10, list.length * 2),
    });
  }
  for (const s of input.setup) {
    if (s.appId && !live.has(s.appId)) continue;
    tasks.push({
      id: `setup:${s.appId ?? 'all'}:${s.title}`,
      kind: 'setup',
      title: s.title,
      why: s.why,
      action: 'Set up',
      appId: s.appId,
      target: { type: 'settings', section: 'keys' },
      score: 5,
    });
  }
  tasks.sort((x, y) => y.score - x.score);

  const stories: BriefApp[] = apps.map((a) => {
    const fresh = recent.filter((r) => r.appId === a.id);
    const days = input.sales.find((s) => s.appId === a.id)?.days ?? [];
    const dl = downloadsOf(days);
    const parts: string[] = [];
    if (dl) {
      const avg = Math.round(dl.average);
      if (dl.latest === 0 && dl.average < 1) parts.push(`No new downloads on ${day(dl.date)}.`);
      else {
        const trend =
          dl.average < 1
            ? ''
            : dl.latest > dl.average * 1.3
              ? `, up from about ${avg} a day`
              : dl.latest < dl.average * 0.7
                ? `, down from about ${avg} a day`
                : ', about usual';
        parts.push(`${plural(dl.latest, 'first-time download')} on ${day(dl.date)}${trend}.`);
      }
    }
    if (fresh.length) {
      const avg = fresh.reduce((n, r) => n + r.rating, 0) / fresh.length;
      parts.push(`${plural(fresh.length, 'new review')}, averaging ${avg.toFixed(1)}★.`);
    }
    const mood: BriefApp['mood'] =
      !fresh.length && (!dl || (dl.latest === 0 && dl.average < 1))
        ? 'quiet'
        : dl && dl.average >= 1 && dl.latest > dl.average * 1.3
          ? 'up'
          : dl && dl.average >= 2 && dl.latest < dl.average * 0.7
            ? 'down'
            : 'steady';
    return {
      appId: a.id,
      name: a.name,
      story: parts.length ? parts.join(' ') : 'Quiet. Nothing new since your last brief.',
      newReviews: fresh.length,
      downloads: dl ? { ...dl, average: Math.round(dl.average * 10) / 10 } : null,
      trend: days.slice(-14).map((d) => d.metrics?.firstTimeDownloads ?? null),
      mood,
    };
  });
  // Lively apps first, quiet ones last.
  const order = { down: 0, up: 1, steady: 2, quiet: 3 } as const;
  stories.sort(
    (x, y) =>
      order[x.mood] - order[y.mood] ||
      (y.downloads?.latest ?? 0) - (x.downloads?.latest ?? 0) ||
      y.newReviews - x.newReviews,
  );

  const wins = recent
    .filter((r) => r.rating === 5 && r.body.trim().length >= 20)
    .sort((x, y) => y.createdAt - x.createdAt)
    .slice(0, 3)
    .map((r) => ({
      appId: r.appId,
      appName: name(r.appId),
      rating: r.rating,
      title: r.title,
      body: r.body,
      author: r.author,
    }));

  const downloads = stories.reduce((n, s) => n + (s.downloads?.latest ?? 0), 0);
  const haveSales = stories.some((s) => s.downloads);
  const unhappy = recent.filter((r) => r.rating <= 2).length;
  const needs = tasks.filter((t) => t.kind !== 'setup').length;
  const failed = tasks.find((t) => t.kind === 'failed_plan');
  const up = stories.filter((s) => s.mood === 'up').length;

  const rejected = tasks.find((t) => t.kind === 'rejection');
  const headline = rejected
    ? rejected.title
    : failed
      ? 'One plan still needs a fix'
      : tasks[0]?.kind === 'unhappy_reviews'
        ? `${plural(recent.filter((r) => r.rating <= 2).length || waiting.filter((r) => r.rating <= 2).length, 'unhappy customer')} to answer first`
        : up > 0 && needs <= 1
          ? 'A good day: downloads are up'
          : needs === 0
            ? 'All quiet. Nothing needs you this morning'
            : `${plural(Math.min(needs, 3), 'thing')} worth your morning`;

  const summary: DailyBrief['summary'] = [{ text: 'Since your last brief, ' }];
  if (haveSales) {
    summary.push({ text: plural(downloads, 'person', 'people'), strong: true });
    summary.push({ text: ' installed your apps for the first time' });
    summary.push({ text: recent.length ? ' and ' : '. ' });
  }
  if (recent.length) {
    summary.push({ text: plural(recent.length, 'new review'), strong: true });
    summary.push({ text: ' came in' });
    if (unhappy) {
      summary.push({ text: ', ' });
      summary.push({ text: `${unhappy} of them unhappy`, strong: true });
    }
    summary.push({ text: '. ' });
  } else if (!haveSales) {
    summary.push({ text: 'no new reviews came in. ' });
  }
  summary.push({
    text:
      needs === 0
        ? 'Nothing is waiting on you.'
        : needs <= 3
          ? `Here’s what deserves your attention.`
          : `Start with the three below; ${needs - 3} more can wait.`,
  });

  return {
    generatedAt: now,
    since: input.since,
    headline,
    summary,
    top: tasks.slice(0, 3),
    more: Math.max(0, tasks.length - 3),
    apps: stories,
    wins,
    muted: { apps: input.apps.length - apps.length, shortReviews: shortCount },
    // Filled in later by the overnight drafts, once replies exist.
    prepared: [],
  };
}
