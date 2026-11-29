import { z } from 'zod';
import { appError } from '@daybreak/core';

/**
 * Sentry REST API (/api/0). Read-only: organizations, projects, issues, one
 * issue's first release, and its latest event's stack trace.
 */
const OrgSchema = z.object({
  slug: z.string(),
  name: z.string(),
  links: z.object({ regionUrl: z.string().optional() }).partial().optional(),
});
const ProjectSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  slug: z.string(),
  name: z.string(),
  platform: z.string().nullable().optional(),
});
/** [epoch seconds, events] buckets, keyed by period ("14d", "24h"). */
const StatsSchema = z.record(z.string(), z.array(z.tuple([z.number(), z.number()])));
const IssueSchema = z.object({
  id: z.string(),
  shortId: z.string(),
  title: z.string(),
  culprit: z.string().nullable().optional(),
  permalink: z.string().nullable().optional(),
  level: z.string().default('error'),
  status: z.string(),
  count: z.union([z.string(), z.number()]).transform((v) => Number(v) || 0),
  userCount: z.number().int().nonnegative().default(0),
  firstSeen: z.string(),
  lastSeen: z.string(),
  stats: StatsSchema.optional(),
});
const IssueDetailSchema = z.object({
  id: z.string(),
  firstRelease: z.object({ version: z.string() }).nullable().optional(),
  lastRelease: z.object({ version: z.string() }).nullable().optional(),
});
const FrameSchema = z.object({
  filename: z.string().nullable().optional(),
  absPath: z.string().nullable().optional(),
  function: z.string().nullable().optional(),
  module: z.string().nullable().optional(),
  lineNo: z.number().nullable().optional(),
  colNo: z.number().nullable().optional(),
  inApp: z.boolean().nullable().optional(),
  context: z
    .array(z.tuple([z.number(), z.string().nullable()]))
    .nullable()
    .optional(),
});
const EventSchema = z.object({
  eventID: z.string(),
  dateCreated: z.string().nullable().optional(),
  release: z.object({ version: z.string() }).nullable().optional(),
  tags: z.array(z.object({ key: z.string(), value: z.string() })).default([]),
  entries: z.array(z.object({ type: z.string(), data: z.unknown() })).default([]),
});
const ExceptionSchema = z.object({
  values: z
    .array(
      z.object({
        type: z.string().nullable().optional(),
        value: z.string().nullable().optional(),
        stacktrace: z
          .object({ frames: z.array(FrameSchema).default([]) })
          .nullable()
          .optional(),
      }),
    )
    .default([]),
});

export interface SentryOrg {
  slug: string;
  name: string;
}
export interface SentryProjectInfo {
  id: string;
  slug: string;
  name: string;
  platform: string | null;
}
export interface SentryIssue {
  id: string;
  shortId: string;
  title: string;
  culprit: string | null;
  permalink: string | null;
  level: string;
  status: 'unresolved' | 'resolved' | 'ignored';
  users: number;
  firstSeen: number;
  lastSeen: number;
  /** Events per day, oldest first, from the 14-day stats. */
  daily: number[];
}
export interface SentryFrame {
  file: string;
  function: string | null;
  line: number | null;
  inApp: boolean;
  /** Up to 5 source lines around the frame, when Sentry has them. */
  context: string[];
}
export interface SentryTrace {
  eventId: string;
  at: number | null;
  release: string | null;
  exceptions: { type: string; value: string; frames: SentryFrame[] }[];
  tags: { key: string; value: string }[];
}

/** Tag keys worth showing next to a crash; everything else stays in Sentry. */
const TAGS = new Set([
  'os',
  'os.name',
  'device',
  'device.family',
  'release',
  'environment',
  'level',
]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const time = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};
/** Region URLs are honored only on Sentry's own domain, so a response can't redirect the token. */
function regionBase(url: string | undefined, fallback: string) {
  if (!url) return fallback;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' &&
      (u.hostname === 'sentry.io' || u.hostname.endsWith('.sentry.io'))
      ? u.origin
      : fallback;
  } catch {
    return fallback;
  }
}

export function createSentryClient(
  token: string,
  opts: { baseUrl?: string; fetch?: typeof fetch } = {},
) {
  const doFetch = opts.fetch ?? fetch;
  const base = new URL(opts.baseUrl ?? 'https://sentry.io').origin;
  const regions = new Map<string, string>();

  async function get<T extends z.ZodType>(
    path: string,
    schema: T,
    origin = base,
  ): Promise<z.output<T>> {
    for (let attempt = 0; attempt < 3; attempt++) {
      let res: Response;
      try {
        res = await doFetch(`${origin}/api/0${path}`, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(20_000),
          redirect: 'error',
        });
      } catch {
        throw appError('UNAVAILABLE', 'Could not reach Sentry. Check your connection.', true);
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 2) {
        const reset = Number(res.headers.get('x-sentry-rate-limit-reset'));
        await res.body?.cancel();
        const wait = Number.isFinite(reset) && reset > 0 ? reset * 1000 - Date.now() : NaN;
        await sleep(
          Number.isFinite(wait) && wait > 0
            ? Math.min(wait, 5000)
            : 400 * 2 ** attempt + Math.random() * 300,
        );
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        if (res.status === 401)
          throw appError(
            'AUTH_EXPIRED',
            'Sentry rejected this token. Create a new one and add it again.',
          );
        if (res.status === 403)
          throw appError(
            'FORBIDDEN',
            'This Sentry token can’t read that. It needs the org:read, project:read and event:read scopes.',
          );
        if (res.status === 404) throw appError('NOT_FOUND', 'Sentry couldn’t find that.');
        if (res.status === 429)
          throw appError(
            'RATE_LIMITED',
            'Sentry is rate limiting requests. Try again shortly.',
            true,
          );
        throw appError('UNAVAILABLE', 'Sentry had a problem. Try again shortly.', true);
      }
      const parsed = schema.safeParse(await res.json().catch(() => null));
      if (!parsed.success) throw appError('STORE_REJECTED', 'Sentry sent an unexpected response.');
      return parsed.data;
    }
    throw appError('UNAVAILABLE', 'Sentry had a problem. Try again shortly.', true);
  }
  const org = (slug: string) => `/organizations/${encodeURIComponent(slug)}`;
  const at = (slug: string) => regions.get(slug) ?? base;

  return {
    async listOrganizations(): Promise<SentryOrg[]> {
      const orgs = await get('/organizations/?member=1', z.array(OrgSchema));
      for (const o of orgs) regions.set(o.slug, regionBase(o.links?.regionUrl, base));
      return orgs.map((o) => ({ slug: o.slug, name: o.name }));
    },
    async listProjects(orgSlug: string): Promise<SentryProjectInfo[]> {
      const projects = await get(
        `${org(orgSlug)}/projects/?per_page=100`,
        z.array(ProjectSchema),
        at(orgSlug),
      );
      return projects.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        platform: p.platform || null,
      }));
    },
    /** Unresolved issues for one project, most frequent first, with 14 days of daily counts. */
    async listIssues(orgSlug: string, projectId: string, limit = 50): Promise<SentryIssue[]> {
      const q = new URLSearchParams({
        project: projectId,
        query: 'is:unresolved',
        sort: 'freq',
        statsPeriod: '14d',
        groupStatsPeriod: '14d',
        limit: String(Math.min(100, limit)),
      });
      const issues = await get(`${org(orgSlug)}/issues/?${q}`, z.array(IssueSchema), at(orgSlug));
      return issues.map((i) => ({
        id: i.id,
        shortId: i.shortId,
        title: i.title,
        culprit: i.culprit || null,
        permalink: i.permalink?.startsWith('https://') ? i.permalink : null,
        level: i.level,
        status: i.status === 'resolved' || i.status === 'ignored' ? i.status : 'unresolved',
        users: i.userCount,
        firstSeen: time(i.firstSeen) ?? 0,
        lastSeen: time(i.lastSeen) ?? 0,
        daily: (i.stats?.['14d'] ?? []).map(([, n]) => Math.max(0, Math.round(n))),
      }));
    },
    /** The release Sentry first saw this issue in. */
    async firstRelease(orgSlug: string, issueId: string): Promise<string | null> {
      const d = await get(
        `${org(orgSlug)}/issues/${encodeURIComponent(issueId)}/?collapse=stats&collapse=tags`,
        IssueDetailSchema,
        at(orgSlug),
      );
      return d.firstRelease?.version ?? null;
    },
    /** The latest event's exceptions, trimmed to what a person or model needs to read. */
    async latestTrace(orgSlug: string, issueId: string): Promise<SentryTrace> {
      const e = await get(
        `${org(orgSlug)}/issues/${encodeURIComponent(issueId)}/events/latest/`,
        EventSchema,
        at(orgSlug),
      );
      const exception = e.entries.find((x) => x.type === 'exception');
      const values = exception ? ExceptionSchema.safeParse(exception.data) : null;
      return {
        eventId: e.eventID,
        at: time(e.dateCreated),
        release: e.release?.version ?? null,
        tags: e.tags.filter((t) => TAGS.has(t.key)).slice(0, 12),
        exceptions: (values?.success ? values.data.values : []).slice(-3).map((v) => ({
          type: (v.type ?? 'Error').slice(0, 200),
          value: (v.value ?? '').slice(0, 1000),
          // Sentry lists frames oldest call first; the crash site is last. Keep the last 40.
          frames: (v.stacktrace?.frames ?? []).slice(-40).map((f) => ({
            file: (f.filename ?? f.absPath ?? f.module ?? '?').slice(0, 300),
            function: f.function?.slice(0, 200) ?? null,
            line: f.lineNo ?? null,
            inApp: f.inApp === true,
            context: (f.context ?? [])
              .slice(0, 5)
              .map(([n, line]) => `${n}: ${(line ?? '').slice(0, 300)}`),
          })),
        })),
      };
    },
  };
}
export type SentryClient = ReturnType<typeof createSentryClient>;
