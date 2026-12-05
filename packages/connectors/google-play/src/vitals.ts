import { z } from 'zod';
import { appError } from '@daybreak/core';
import { makeGoogleToken, PackageNameSchema, type ServiceAccount } from './index';

/**
 * Android vitals (user-perceived crash and ANR rates) from the Play Developer
 * Reporting API, read-only. Daily data lags by a day or two, so each query
 * ends at the newest day Google says is complete.
 */
const SCOPE = 'https://www.googleapis.com/auth/playdeveloperreporting';
const BASE = 'https://playdeveloperreporting.googleapis.com/v1beta1';

export interface VitalsDay {
  /** YYYY-MM-DD in Google's reporting time zone. */
  date: string;
  versionCode: string;
  /** Share of daily users who hit a crash (or ANR), 0–1. */
  rate: number | null;
  distinctUsers: number | null;
}

const DateTime = z.object({
  year: z.number(),
  month: z.number(),
  day: z.number(),
  timeZone: z.object({ id: z.string() }).optional(),
});
const MetricSet = z.object({
  freshnessInfo: z
    .object({
      freshnesses: z
        .array(z.object({ aggregationPeriod: z.string(), latestEndTime: DateTime }))
        .optional(),
    })
    .optional(),
});
const Decimal = z.object({ value: z.string() }).optional();
const QueryResult = z.object({
  rows: z
    .array(
      z.object({
        startTime: DateTime,
        dimensions: z
          .array(z.object({ dimension: z.string(), stringValue: z.string().optional() }))
          .optional(),
        metrics: z.array(z.object({ metric: z.string(), decimalValue: Decimal })).optional(),
      }),
    )
    .optional(),
});

const iso = (d: { year: number; month: number; day: number }) =>
  `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;

export function createPlayVitalsReader(
  account: ServiceAccount,
  opts: { fetch?: typeof fetch; now?: () => number } = {},
) {
  const doFetch = opts.fetch ?? fetch;
  const token = makeGoogleToken(account, SCOPE, opts);

  async function call(url: string, body?: unknown): Promise<unknown> {
    let res: Response;
    try {
      res = await doFetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${await token()}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw appError('UNAVAILABLE', 'Could not reach Google. Check your connection.', true);
    }
    const out: unknown = await res.json().catch(() => null);
    if (res.ok) return out;
    const message = JSON.stringify(out ?? '');
    if (res.status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(message))
      throw appError(
        'FORBIDDEN',
        'The Google Play Developer Reporting API is off for this service account’s Cloud project. Enable it in Google Cloud Console → APIs & Services, then try again.',
      );
    if (res.status === 401 || res.status === 403)
      throw appError(
        'FORBIDDEN',
        `${account.clientEmail} can’t read Android vitals. Give it “View app information” in Play Console.`,
      );
    if (res.status === 404)
      throw appError('NOT_FOUND', 'Google Play has no vitals for this app yet.');
    if (res.status === 429)
      throw appError('RATE_LIMITED', 'Google is rate limiting requests. Try again shortly.', true);
    throw appError('UNAVAILABLE', `Google Play returned ${res.status} for vitals.`, true);
  }

  async function daily(
    packageName: string,
    set: 'crashRateMetricSet' | 'anrRateMetricSet',
    metric: 'crashRate' | 'anrRate',
    days: number,
  ): Promise<VitalsDay[]> {
    const pkg = PackageNameSchema.parse(packageName);
    const name = `${BASE}/apps/${encodeURIComponent(pkg)}/${set}`;
    const meta = MetricSet.parse(await call(name));
    const end = meta.freshnessInfo?.freshnesses?.find(
      (f) => f.aggregationPeriod === 'DAILY',
    )?.latestEndTime;
    if (!end) return [];
    const endDate = new Date(Date.UTC(end.year, end.month - 1, end.day));
    const start = new Date(endDate.getTime() - days * 86_400_000);
    const tz = end.timeZone ?? { id: 'America/Los_Angeles' };
    const result = QueryResult.parse(
      await call(`${name}:query`, {
        timelineSpec: {
          aggregationPeriod: 'DAILY',
          startTime: {
            year: start.getUTCFullYear(),
            month: start.getUTCMonth() + 1,
            day: start.getUTCDate(),
            timeZone: tz,
          },
          endTime: { year: end.year, month: end.month, day: end.day, timeZone: tz },
        },
        dimensions: ['versionCode'],
        metrics: [metric, 'distinctUsers'],
        pageSize: 1000,
      }),
    );
    return (result.rows ?? []).map((r) => {
      const value = (m: string) => {
        const v = r.metrics?.find((x) => x.metric === m)?.decimalValue?.value;
        return v === undefined ? null : Number(v);
      };
      return {
        date: iso(r.startTime),
        versionCode:
          r.dimensions?.find((d) => d.dimension === 'versionCode')?.stringValue ?? 'unknown',
        rate: value(metric),
        distinctUsers: value('distinctUsers'),
      };
    });
  }

  return {
    crashRate: (pkg: string, days: number) => daily(pkg, 'crashRateMetricSet', 'crashRate', days),
    anrRate: (pkg: string, days: number) => daily(pkg, 'anrRateMetricSet', 'anrRate', days),
  };
}
