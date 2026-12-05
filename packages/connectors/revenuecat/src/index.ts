import { z } from 'zod';
import { appError } from '@daybreak/core';

/** RevenueCat REST API v2. Secret keys (sk_…) are scoped to one project. */
export const RC_BASE = 'https://api.revenuecat.com/v2';

/** Shape check only; RevenueCat itself is the real verification. */
export const RevenueCatKeySchema = z
  .string()
  .trim()
  .regex(/^sk_[A-Za-z0-9_-]{10,200}$/, 'Use a RevenueCat secret API key (it starts with sk_)');

const List = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), next_page: z.string().nullable().optional() });

const ProjectSchema = z.object({ id: z.string(), name: z.string() });
const AppSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  app_store: z.object({ bundle_id: z.string().nullable().optional() }).nullable().optional(),
  play_store: z.object({ package_name: z.string().nullable().optional() }).nullable().optional(),
});
const MetricSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  unit: z.string().nullable().optional(),
  period: z.string().nullable().optional(),
  value: z.number(),
  last_updated_at: z.number().nullable().optional(),
});
const OverviewSchema = z.object({
  currency: z.string().nullable().optional(),
  metrics: z.array(MetricSchema),
});

export interface RcProject {
  id: string;
  name: string;
}
export interface RcApp {
  id: string;
  name: string;
  store: 'app_store' | 'play_store' | 'other';
  bundleId: string | null;
  packageName: string | null;
}
export interface RcMetric {
  id: string;
  name: string;
  description: string | null;
  /** "$" for money, "#" for counts (as RevenueCat reports it). */
  unit: string | null;
  /** ISO 8601 duration, e.g. "P28D"; "P0D" means "right now". */
  period: string | null;
  value: number;
  updatedAt: number | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Charts the agent may read: subscription health over time. */
export const RC_CHARTS = [
  'mrr',
  'revenue',
  'actives',
  'actives_new',
  'trials_new',
  'trial_conversion_rate',
  'churn',
  'refund_rate',
] as const;
export type RcChartName = (typeof RC_CHARTS)[number];

export interface RcChart {
  name: RcChartName;
  title: string;
  unit: string | null;
  currency: string | null;
  resolution: 'day' | 'week' | 'month';
  points: { date: string; values: Record<string, number | null>; incomplete: boolean }[];
}

const ChartSchema = z.object({
  display_name: z.string().optional(),
  yaxis_currency: z.string().nullable().optional(),
  measures: z
    .array(
      z.object({ display_name: z.string().optional(), unit: z.string().nullable().optional() }),
    )
    .optional(),
  values: z
    .array(
      z.union([
        z.object({
          cohort: z.number(),
          measure: z.number().int().optional(),
          value: z.number().nullable().optional(),
          incomplete: z.boolean().optional(),
        }),
        z.array(z.number().nullable()).min(1),
      ]),
    )
    .optional(),
});

export function createRevenueCatClient(secretKey: string, opts: { fetch?: typeof fetch } = {}) {
  const doFetch = opts.fetch ?? fetch;
  const key = RevenueCatKeySchema.parse(secretKey);

  async function get<T extends z.ZodType>(path: string, schema: T): Promise<z.output<T>> {
    for (let attempt = 0; attempt < 3; attempt++) {
      let res: Response;
      try {
        res = await doFetch(`${RC_BASE}${path}`, {
          headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(15_000),
          redirect: 'error',
        });
      } catch {
        throw appError('UNAVAILABLE', 'Could not reach RevenueCat. Check your connection.', true);
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 2) {
        const after = Number(res.headers.get('retry-after'));
        await res.body?.cancel();
        await sleep(
          Number.isFinite(after) && after > 0
            ? Math.min(after * 1000, 3000)
            : 300 * 2 ** attempt + Math.random() * 300,
        );
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        if (res.status === 401)
          throw appError(
            'AUTH_EXPIRED',
            'RevenueCat rejected this key. Check it’s a v2 secret key.',
          );
        if (res.status === 403)
          throw appError(
            'FORBIDDEN',
            'This RevenueCat key can’t read that. Give it read access to project configuration and charts & metrics.',
          );
        if (res.status === 404)
          throw appError('NOT_FOUND', 'RevenueCat couldn’t find that project.');
        if (res.status === 429)
          throw appError(
            'RATE_LIMITED',
            'RevenueCat is rate limiting requests. Try again shortly.',
            true,
          );
        throw appError('UNAVAILABLE', 'RevenueCat had a problem. Try again shortly.', true);
      }
      const parsed = schema.safeParse(await res.json().catch(() => null));
      if (!parsed.success)
        throw appError('STORE_REJECTED', 'RevenueCat sent an unexpected response.');
      return parsed.data;
    }
    throw appError('UNAVAILABLE', 'RevenueCat had a problem. Try again shortly.', true);
  }

  return {
    async listProjects(): Promise<RcProject[]> {
      return (await get('/projects?limit=20', List(ProjectSchema))).items;
    },
    async listApps(projectId: string): Promise<RcApp[]> {
      const r = await get(
        `/projects/${encodeURIComponent(projectId)}/apps?limit=50`,
        List(AppSchema),
      );
      return r.items.map((a) => ({
        id: a.id,
        name: a.name,
        store: a.type === 'app_store' || a.type === 'play_store' ? a.type : 'other',
        bundleId: a.app_store?.bundle_id ?? null,
        packageName: a.play_store?.package_name ?? null,
      }));
    },
    /**
     * One chart from RevenueCat's Charts API, as plain daily/weekly/monthly
     * points. Incomplete periods (still filling in) are marked.
     */
    async chart(
      projectId: string,
      name: RcChartName,
      opts: { startDate: string; endDate: string; resolution: 'day' | 'week' | 'month' },
    ): Promise<RcChart> {
      const q = new URLSearchParams({
        start_date: opts.startDate,
        end_date: opts.endDate,
        resolution: opts.resolution,
      });
      const r = await get(
        `/projects/${encodeURIComponent(projectId)}/charts/${name}?${q.toString()}`,
        ChartSchema,
      );
      const measures = (r.measures ?? []).map((m, i) => m.display_name ?? `Measure ${i + 1}`);
      const byCohort = new Map<
        number,
        { values: Record<string, number | null>; incomplete: boolean }
      >();
      const put = (cohort: number, measure: number, value: number | null, incomplete: boolean) => {
        const row = byCohort.get(cohort) ?? { values: {}, incomplete: false };
        row.values[measures[measure] ?? `Measure ${measure + 1}`] = value;
        row.incomplete ||= incomplete;
        byCohort.set(cohort, row);
      };
      for (const v of r.values ?? []) {
        if (Array.isArray(v)) {
          const [cohort, ...vals] = v;
          vals.forEach((val, i) => put(cohort ?? 0, i, val ?? null, false));
        } else put(v.cohort, v.measure ?? 0, v.value ?? null, v.incomplete ?? false);
      }
      return {
        name,
        title: r.display_name ?? name,
        unit: r.measures?.[0]?.unit ?? null,
        currency: r.yaxis_currency ?? null,
        resolution: opts.resolution,
        points: [...byCohort]
          .sort(([a], [b]) => a - b)
          .map(([cohort, row]) => ({
            // Cohorts are Unix seconds at the start of the period.
            date: new Date(cohort * 1000).toISOString().slice(0, 10),
            ...row,
          })),
      };
    },
    /** Project-wide headline metrics (MRR, active subscriptions, trials, revenue…). */
    async overview(projectId: string, currency = 'USD'): Promise<RcMetric[]> {
      const r = await get(
        `/projects/${encodeURIComponent(projectId)}/metrics/overview?currency=${encodeURIComponent(currency)}`,
        OverviewSchema,
      );
      return r.metrics.map((m) => ({
        id: m.id,
        name: m.name,
        description: m.description ?? null,
        unit: m.unit ?? null,
        period: m.period ?? null,
        value: m.value,
        updatedAt: m.last_updated_at ?? null,
      }));
    },
  };
}
export type RevenueCatClient = ReturnType<typeof createRevenueCatClient>;
