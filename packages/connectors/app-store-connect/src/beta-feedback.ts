import { parse, q, str, type R } from './release-shared';
import type { AscHttp } from './subscriptions';

/**
 * TestFlight feedback (screenshot and crash submissions), read-only. Tester
 * emails and names are never read: the agent needs what broke, not who said so.
 */
export interface BetaFeedback {
  id: string;
  kind: 'screenshot' | 'crash';
  createdAt: string | null;
  comment: string | null;
  build: string | null;
  device: string | null;
  os: string | null;
  locale: string | null;
}

const FIELDS = 'createdDate,comment,deviceModel,osVersion,locale,build';

async function read(
  http: AscHttp,
  ascAppId: string,
  kind: BetaFeedback['kind'],
  limit: number,
): Promise<BetaFeedback[]> {
  const type =
    kind === 'crash' ? 'betaFeedbackCrashSubmissions' : 'betaFeedbackScreenshotSubmissions';
  const d = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/${type}`, {
        [`fields[${type}]`]: FIELDS,
        include: 'build',
        'fields[builds]': 'version',
        sort: '-createdDate',
        limit,
      }),
    ),
  );
  const builds = new Map(d.included.filter((r) => r.type === 'builds').map((b) => [b.id, b]));
  const buildOf = (r: R) => {
    const rel = (r.relationships?.build as { data?: { id?: string } } | undefined)?.data?.id;
    return rel ? (str(builds.get(rel), 'version') ?? null) : null;
  };
  return d.data.map((r) => ({
    id: r.id,
    kind,
    createdAt: str(r, 'createdDate'),
    comment: str(r, 'comment'),
    build: buildOf(r),
    device: str(r, 'deviceModel'),
    os: str(r, 'osVersion'),
    locale: str(r, 'locale'),
  }));
}

/** The newest feedback of both kinds, newest first. */
export async function readBetaFeedback(
  http: AscHttp,
  ascAppId: string,
  limit = 30,
): Promise<BetaFeedback[]> {
  const [shots, crashes] = await Promise.all([
    read(http, ascAppId, 'screenshot', limit),
    read(http, ascAppId, 'crash', limit),
  ]);
  return [...shots, ...crashes]
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    .slice(0, limit);
}
