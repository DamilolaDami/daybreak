import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, notInArray } from 'drizzle-orm';
import { CrashIssueSchema, type CrashIssue, type CrashSignal } from '@daybreak/contracts';
import type { DB } from '../open';
import { crashIssues } from '../schema';

export type CrashInput = Omit<CrashIssue, 'id' | 'appId' | 'source' | 'syncedAt'> & {
  raw: unknown;
};
export interface CrashAlert {
  appId: string;
  issueId: string;
  title: string;
  signal: Exclude<CrashSignal, 'steady'>;
}

const toIssue = (r: typeof crashIssues.$inferSelect): CrashIssue =>
  CrashIssueSchema.parse({
    id: r.id,
    appId: r.appId,
    source: r.source,
    externalId: r.externalId,
    shortId: r.shortId,
    title: r.title,
    culprit: r.culprit,
    level: r.level,
    permalink: r.permalink,
    firstSeen: r.firstSeen,
    lastSeen: r.lastSeen,
    events24h: r.events24h,
    median7d: r.median7d,
    daily: r.dailyJson,
    users: r.users,
    release: r.release,
    status: r.status,
    signal: r.signal,
    syncedAt: r.syncedAt,
  });

/** Crash issues per app. The worker is the only writer. */
export function createCrashRepo(db: DB) {
  return {
    /**
     * Save one app's unresolved issues. Rows that dropped off Sentry's
     * unresolved list are marked resolved. Returns issues that just became
     * new or spiking, for a notification.
     */
    replaceForApp(appId: string, issues: CrashInput[], syncedAt: number): CrashAlert[] {
      return db.transaction((tx) => {
        const before = new Map(
          tx
            .select({ externalId: crashIssues.externalId, signal: crashIssues.signal })
            .from(crashIssues)
            .where(and(eq(crashIssues.appId, appId), eq(crashIssues.source, 'sentry')))
            .all()
            .map((r) => [r.externalId, r.signal]),
        );
        const alerts: CrashAlert[] = [];
        for (const i of issues) {
          const row = {
            shortId: i.shortId,
            title: i.title,
            culprit: i.culprit,
            level: i.level,
            permalink: i.permalink,
            firstSeen: i.firstSeen,
            lastSeen: i.lastSeen,
            events24h: i.events24h,
            median7d: i.median7d,
            dailyJson: i.daily,
            users: i.users,
            release: i.release,
            status: i.status,
            signal: i.signal,
            rawJson: i.raw,
            syncedAt,
          };
          const saved = tx
            .insert(crashIssues)
            .values({ id: randomUUID(), appId, source: 'sentry', externalId: i.externalId, ...row })
            .onConflictDoUpdate({
              target: [crashIssues.appId, crashIssues.source, crashIssues.externalId],
              set: row,
            })
            .returning({ id: crashIssues.id })
            .get();
          const was = before.get(i.externalId);
          if (i.signal !== 'steady' && was !== i.signal)
            alerts.push({ appId, issueId: saved.id, title: i.title, signal: i.signal });
        }
        const keep = issues.map((i) => i.externalId);
        tx.update(crashIssues)
          .set({ status: 'resolved', signal: 'steady', syncedAt })
          .where(
            and(
              eq(crashIssues.appId, appId),
              eq(crashIssues.status, 'unresolved'),
              ...(keep.length ? [notInArray(crashIssues.externalId, keep)] : []),
            ),
          )
          .run();
        return alerts;
      });
    },
    /** Unresolved issues for these apps (ranking happens in core). */
    unresolved(appIds: string[]): CrashIssue[] {
      if (appIds.length === 0) return [];
      return db
        .select()
        .from(crashIssues)
        .where(and(inArray(crashIssues.appId, appIds), eq(crashIssues.status, 'unresolved')))
        .orderBy(desc(crashIssues.events24h))
        .all()
        .map(toIssue);
    },
    get(id: string): (CrashIssue & { raw: unknown }) | null {
      const r = db.select().from(crashIssues).where(eq(crashIssues.id, id)).get();
      return r ? { ...toIssue(r), raw: r.rawJson } : null;
    },
    /** Forget an app's issues (e.g. after unlinking its Sentry project). */
    clearApp(appId: string) {
      db.delete(crashIssues).where(eq(crashIssues.appId, appId)).run();
    },
  };
}
