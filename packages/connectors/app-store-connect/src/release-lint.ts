import { parse, q, rel, str, type R } from './release-shared';
import type { ReadinessCheck } from './release-read';
import type { AscHttp } from './subscriptions';

/** Apple's limits, in characters. */
const VERSION_LIMITS: Record<string, [string, number]> = {
  description: ['description', 4000],
  keywords: ['keywords', 100],
  promotionalText: ['promotional text', 170],
  whatsNew: ['What’s New', 4000],
};
const INFO_LIMITS: Record<string, [string, number]> = {
  name: ['name', 30],
  subtitle: ['subtitle', 30],
};

const list = (items: string[], max = 4) =>
  items.slice(0, max).join('; ') + (items.length > max ? `; and ${items.length - max} more` : '');

/**
 * Text checks across every language of the version and app info: what
 * Apple refuses at submission (too long, or empty where it's required).
 * Works on data readReadiness already fetched.
 */
export function lintLocalizations(input: {
  versionLocs: R[];
  infoLocs: R[];
  isUpdate: boolean;
  /** Its required fields have their own checks already. */
  primaryLocale: string | null;
}): ReadinessCheck[] {
  const tooLong: string[] = [];
  const empty: string[] = [];
  const scan = (locs: R[], limits: Record<string, [string, number]>) => {
    for (const l of locs) {
      const locale = str(l, 'locale') ?? '?';
      for (const [field, [label, max]] of Object.entries(limits)) {
        const v = str(l, field);
        if (v && [...v].length > max) tooLong.push(`${locale} ${label} ${[...v].length}/${max}`);
      }
    }
  };
  scan(input.versionLocs, VERSION_LIMITS);
  scan(input.infoLocs, INFO_LIMITS);

  const required = [
    'description',
    'keywords',
    'supportUrl',
    ...(input.isUpdate ? ['whatsNew'] : []),
  ];
  const others = input.versionLocs.filter((l) => str(l, 'locale') !== input.primaryLocale);
  for (const l of others) {
    const gaps = required.filter((f) => !str(l, f)?.trim());
    if (gaps.length)
      empty.push(
        `${str(l, 'locale') ?? '?'}: ${gaps.map((f) => (f === 'supportUrl' ? 'support URL' : (VERSION_LIMITS[f]?.[0] ?? f))).join(', ')}`,
      );
  }
  for (const l of input.infoLocs)
    if (!str(l, 'name')?.trim()) empty.push(`${str(l, 'locale') ?? '?'}: name`);

  const checks: ReadinessCheck[] = [
    tooLong.length
      ? {
          id: 'textLimits',
          label: 'Text length',
          status: 'missing',
          detail: `Over Apple’s limit: ${list(tooLong)}.`,
          fix: 'agent',
        }
      : {
          id: 'textLimits',
          label: 'Text length',
          status: 'ok',
          detail: 'Everything is within Apple’s limits.',
          fix: null,
        },
  ];
  if (others.length || empty.length)
    checks.push(
      empty.length
        ? {
            id: 'languages',
            label: 'Other languages',
            status: 'missing',
            detail: `Empty: ${list(empty)}.`,
            fix: 'agent',
          }
        : {
            id: 'languages',
            label: 'Other languages',
            status: 'ok',
            detail: `${others.length} more filled in.`,
            fix: null,
          },
    );
  return checks;
}

/**
 * Subscriptions Apple can't review yet. A subscription missing metadata
 * (a price, a localization, the review screenshot) holds up its first
 * review, which goes in with an app version. Null when the app has none.
 */
export async function subscriptionReadiness(
  http: AscHttp,
  ascAppId: string,
): Promise<ReadinessCheck | null> {
  const doc = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/subscriptionGroups`, {
        include: 'subscriptions',
        'fields[subscriptions]': 'name,state',
        limit: 20,
        'limit[subscriptions]': 50,
      }),
    ),
  );
  const ids = new Set(doc.data.flatMap((g) => rel(g, 'subscriptions')));
  const subs = doc.included.filter((r) => r.type === 'subscriptions' && ids.has(r.id));
  if (!subs.length) return null;
  const named = (states: string[]) =>
    subs.filter((s) => states.includes(str(s, 'state') ?? '')).map((s) => str(s, 'name') ?? s.id);
  const missing = named(['MISSING_METADATA']);
  const rejected = named(['REJECTED', 'DEVELOPER_ACTION_NEEDED']);
  if (missing.length)
    return {
      id: 'subscriptions',
      label: 'Subscriptions',
      status: 'missing',
      detail: `Missing metadata: ${list(missing)}. Each needs a price, a display name and a review screenshot.`,
      fix: 'agent',
    };
  if (rejected.length)
    return {
      id: 'subscriptions',
      label: 'Subscriptions',
      status: 'warning',
      detail: `Need changes after review: ${list(rejected)}.`,
      fix: 'user',
    };
  return {
    id: 'subscriptions',
    label: 'Subscriptions',
    status: 'ok',
    detail: `${subs.length} ready.`,
    fix: null,
  };
}
