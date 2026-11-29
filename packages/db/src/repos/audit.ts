import { and, desc, gte, like, notLike, sql } from 'drizzle-orm';
import type { AuditLog } from '@daybreak/core';
import type { DB } from '../open';
import { auditLog } from '../schema';

export function createAuditLog(db: DB): AuditLog {
  return {
    append: (e) =>
      void db
        .insert(auditLog)
        .values({
          at: Date.now(),
          actor: e.actor,
          action: e.action,
          target: e.target,
          payloadJson: e.payload,
          resultJson: e.result,
        })
        .run(),
  };
}

/**
 * Reads over the audit log. Applied steps are written with the target
 * `<appId>/<planId>/<stepId>` by the apply engine, so they can be grouped
 * back into "what the user changed, and when".
 */
export function createAuditReader(db: DB) {
  const planOf = sql<string>`substr(${auditLog.target}, 38, 36)`;
  return {
    /** Plans with at least one applied step since `since`, newest first. */
    appliedPlans(q: { appId?: string; since: number }) {
      return db
        .select({
          appId: sql<string>`substr(${auditLog.target}, 1, 36)`,
          planId: planOf,
          at: sql<number>`max(${auditLog.at})`,
          steps: sql<number>`count(*)`,
        })
        .from(auditLog)
        .where(
          and(
            gte(auditLog.at, q.since),
            like(auditLog.action, 'plan.step.%'),
            notLike(auditLog.action, '%.failed'),
            q.appId ? like(auditLog.target, `${q.appId}/%`) : undefined,
          ),
        )
        .groupBy(planOf)
        .orderBy(desc(sql`max(${auditLog.at})`))
        .limit(200)
        .all()
        .map((r) => ({ ...r, at: Number(r.at), steps: Number(r.steps) }));
    },

    /** Applied steps of one kind since `since`, per app (e.g. review replies sent). */
    countByApp(stepKind: string, since: number) {
      return db
        .select({
          appId: sql<string>`substr(${auditLog.target}, 1, 36)`,
          count: sql<number>`count(*)`,
        })
        .from(auditLog)
        .where(and(gte(auditLog.at, since), sql`${auditLog.action} = ${`plan.step.${stepKind}`}`))
        .groupBy(sql`substr(${auditLog.target}, 1, 36)`)
        .all()
        .map((r) => ({ appId: r.appId, count: Number(r.count) }));
    },
  };
}
export type AuditReader = ReturnType<typeof createAuditReader>;
