import type { PlanSummary, RecapApp, Review, SalesDay, WeeklyRecap } from '@daybreak/contracts';

const DAY = 86_400_000;

export interface RecapInput {
  apps: { id: string; name: string }[];
  /** Reviews written in the last 14 days (any status); only the last 7 count. */
  reviews: Review[];
  /** Replies sent this week, per app. */
  replies: { appId: string; count: number }[];
  /** Plans that finished applying this week. */
  applied: (Pick<PlanSummary, 'appId' | 'title' | 'status'> & { at: number })[];
  /** Daily App Store days per app, oldest first: the last 14 days. */
  sales: { appId: string; days: SalesDay[] }[];
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const sum = (days: SalesDay[]) =>
  days.reduce((n, d) => n + (d.metrics?.firstTimeDownloads ?? 0), 0);
const avg = (rs: Review[]) =>
  rs.length ? Math.round((rs.reduce((n, r) => n + r.rating, 0) / rs.length) * 10) / 10 : null;

/** The Friday recap: what the week added up to, from facts only (no model). */
export function composeRecap(input: RecapInput, now: number): WeeklyRecap {
  const since = now - 7 * DAY;
  const week = input.reviews.filter((r) => r.createdAt >= since && r.createdAt <= now);

  const apps: RecapApp[] = input.apps.map((a) => {
    const days = input.sales.find((s) => s.appId === a.id)?.days ?? [];
    const have = days.some((d) => d.metrics);
    const mine = week.filter((r) => r.appId === a.id);
    return {
      appId: a.id,
      name: a.name,
      downloads: have ? { week: sum(days.slice(-7)), previous: sum(days.slice(-14, -7)) } : null,
      reviews: mine.length,
      rating: avg(mine),
      replies: input.replies.find((r) => r.appId === a.id)?.count ?? 0,
      shipped: input.applied
        .filter((p) => p.appId === a.id && p.status !== 'failed' && p.at >= since)
        .map((p) => p.title)
        .slice(0, 20),
    };
  });

  const withSales = apps.filter((a) => a.downloads);
  const downloads = withSales.length
    ? withSales.reduce((n, a) => n + (a.downloads?.week ?? 0), 0)
    : null;
  const previousDownloads = withSales.length
    ? withSales.reduce((n, a) => n + (a.downloads?.previous ?? 0), 0)
    : null;
  const replies = apps.reduce((n, a) => n + a.replies, 0);
  const plansApplied = apps.reduce((n, a) => n + a.shipped.length, 0);
  const rating = avg(week);

  const highlights: string[] = [];
  if (downloads !== null && previousDownloads !== null) {
    const change =
      previousDownloads === 0
        ? null
        : Math.round(((downloads - previousDownloads) / previousDownloads) * 100);
    highlights.push(
      change === null
        ? `${plural(downloads, 'first-time download')} this week.`
        : `${plural(downloads, 'first-time download')}, ${change === 0 ? 'the same as' : `${Math.abs(change)}% ${change > 0 ? 'more than' : 'fewer than'}`} last week.`,
    );
    const best = [...withSales].sort(
      (x, y) =>
        (y.downloads?.week ?? 0) -
        (y.downloads?.previous ?? 0) -
        ((x.downloads?.week ?? 0) - (x.downloads?.previous ?? 0)),
    )[0];
    const gain = best?.downloads ? best.downloads.week - best.downloads.previous : 0;
    if (best && withSales.length > 1 && gain > 0)
      highlights.push(`${best.name} grew the most, with ${plural(gain, 'more download')}.`);
  }
  if (week.length)
    highlights.push(
      `${plural(week.length, 'new review')} averaging ${rating?.toFixed(1)}★${replies ? `, and you sent ${plural(replies, 'reply', 'replies')}` : ''}.`,
    );
  else if (replies) highlights.push(`You sent ${plural(replies, 'reply', 'replies')}.`);
  if (plansApplied)
    highlights.push(
      `You shipped ${plural(plansApplied, 'store change')}: ${apps
        .flatMap((a) => a.shipped)
        .slice(0, 3)
        .map((t) => `“${t}”`)
        .join(', ')}${plansApplied > 3 ? ', and more' : ''}.`,
    );

  const up =
    downloads !== null &&
    previousDownloads !== null &&
    previousDownloads > 0 &&
    downloads > previousDownloads * 1.1;
  const down =
    downloads !== null &&
    previousDownloads !== null &&
    previousDownloads > 0 &&
    downloads < previousDownloads * 0.9;
  const headline = up
    ? 'A good week: downloads are up'
    : down
      ? 'A slower week for downloads'
      : plansApplied
        ? `A busy week: ${plural(plansApplied, 'change')} shipped`
        : week.length || downloads
          ? 'A steady week'
          : 'A quiet week';

  return {
    generatedAt: now,
    since,
    headline,
    highlights: highlights.length ? highlights : ['Nothing new came in this week.'],
    totals: {
      downloads,
      previousDownloads,
      reviews: week.length,
      rating,
      replies,
      plansApplied,
    },
    apps,
  };
}

/** This Friday's recap time (local), as epoch ms; the hour is when the week winds down. */
export function recapTime(now: number, hour = 16): number {
  const d = new Date(now);
  d.setDate(d.getDate() - ((d.getDay() + 2) % 7));
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}
