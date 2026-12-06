import type { CrashIssue, RolloutChange, Rollouts } from '@daybreak/contracts';

/** One day of a Play vitals rate for one version code (share of daily users, 0–1). */
export interface VitalsPoint {
  date: string;
  versionCode: string;
  rate: number | null;
  distinctUsers: number | null;
}

export interface RolloutAlarm {
  store: 'app_store' | 'google_play';
  /** What is being rolled out: a version string or the version codes. */
  release: string;
  /** Dedupe key: one alarm per release and store. */
  key: string;
  /** Plain words for the notification and the plan's goal. */
  reason: string;
  change: RolloutChange;
}

/**
 * Google's "bad behavior" thresholds: above these Play may lower an app's
 * visibility. We only alarm above them, and only when the new release is
 * clearly worse than the ones before it, so noise in small samples is ignored.
 */
export const PLAY_CRASH_BAD = 0.0109;
export const PLAY_ANR_BAD = 0.0047;
const MIN_USERS = 200;
const DAYS = 3;

/** Weighted mean rate over the newest `DAYS` days with data, or null. */
function meanRate(points: VitalsPoint[], codes: (code: string) => boolean) {
  const rows = points.filter((p) => codes(p.versionCode) && p.rate !== null);
  const days = [...new Set(rows.map((p) => p.date))].sort().slice(-DAYS);
  const recent = rows.filter((p) => days.includes(p.date));
  const users = recent.reduce((n, p) => n + (p.distinctUsers ?? 0), 0);
  if (!recent.length) return null;
  if (users === 0)
    return { rate: recent.reduce((n, p) => n + (p.rate ?? 0), 0) / recent.length, users };
  return {
    rate: recent.reduce((n, p) => n + (p.rate ?? 0) * (p.distinctUsers ?? 0), 0) / users,
    users,
  };
}

const pct = (r: number) => `${(r * 100).toFixed(2)}%`;

function judgePlay(
  rollouts: Rollouts,
  vitals: { crash: VitalsPoint[]; anr: VitalsPoint[] },
): RolloutAlarm | null {
  const staged = rollouts.googlePlay?.find(
    (r) => r.status === 'inProgress' && r.userFraction !== null,
  );
  if (!staged || !staged.versionCodes.length) return null;
  const fresh = new Set(staged.versionCodes);
  for (const [metric, points, bad] of [
    ['crash rate', vitals.crash, PLAY_CRASH_BAD],
    ['ANR rate', vitals.anr, PLAY_ANR_BAD],
  ] as const) {
    const now = meanRate(points, (c) => fresh.has(c));
    const before = meanRate(points, (c) => !fresh.has(c));
    if (!now || now.users < MIN_USERS || now.rate < bad) continue;
    if (before && now.rate < Math.max(before.rate * 2, before.rate + 0.005)) continue;
    const codes = staged.versionCodes.join(', ');
    return {
      store: 'google_play',
      release: codes,
      key: `google_play:${codes}`,
      reason: `The staged Google Play release (${codes}) has a ${metric} of ${pct(now.rate)}${before ? `, up from ${pct(before.rate)}` : ''}, above Google’s ${pct(bad)} threshold`,
      change: { store: 'google_play', action: 'halt', versionCodes: staged.versionCodes },
    };
  }
  return null;
}

function judgeAppStore(rollouts: Rollouts, crashes: CrashIssue[]): RolloutAlarm | null {
  const phased = rollouts.appStore;
  if (!phased || phased.state !== 'ACTIVE') return null;
  const v = phased.versionString;
  // Sentry release names vary ("2.3.0", "com.app@2.3.0+45"); match the version as a token.
  const inRelease = (r: string | null) =>
    !!r && new RegExp(`(^|[@\\s/-])${v.replace(/\./g, '\\.')}([+\\s(]|$)`).test(r);
  const bad = crashes.filter(
    (c) =>
      c.status === 'unresolved' &&
      (c.signal === 'spike' || c.signal === 'new' || c.signal === 'regressed') &&
      inRelease(c.release) &&
      c.events24h >= 10,
  );
  const lead = bad.sort((a, b) => b.events24h - a.events24h)[0];
  if (!lead) return null;
  return {
    store: 'app_store',
    release: v,
    key: `app_store:${v}`,
    reason: `${bad.length === 1 ? 'A crash' : `${bad.length} crashes`} started with ${v} during its phased release (${lead.events24h} events in 24 hours, ${lead.shortId})`,
    change: { store: 'app_store', action: 'pause' },
  };
}

/** Should a release that is still rolling out be paused or halted? One alarm per store. */
export function judgeRollouts(input: {
  rollouts: Rollouts;
  vitals: { crash: VitalsPoint[]; anr: VitalsPoint[] } | null;
  crashes: CrashIssue[];
}): RolloutAlarm[] {
  const out: RolloutAlarm[] = [];
  const play = input.vitals ? judgePlay(input.rollouts, input.vitals) : null;
  if (play) out.push(play);
  const asc = judgeAppStore(input.rollouts, input.crashes);
  if (asc) out.push(asc);
  return out;
}
