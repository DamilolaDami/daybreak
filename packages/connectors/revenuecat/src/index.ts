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
