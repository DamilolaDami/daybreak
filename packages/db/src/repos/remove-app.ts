import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { BriefRulesSchema } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { DB } from '../open';
import { apps, auditLog, jobs, plans, reviewWork, settings } from '../schema';

const JobScope = z.object({
  appId: z.string().optional(),
  planId: z.string().optional(),
  credentialId: z.string().optional(),
});

/** Local removal only. Store credentials and the append-only audit trail survive. */
export function removeAppData(db: DB, appId: string): void {
  db.transaction((tx) => {
    const app = tx.select().from(apps).where(eq(apps.id, appId)).get();
    if (!app) throw appError('NOT_FOUND', 'This app is no longer in Daybreak.');
    const appPlans = tx.select().from(plans).where(eq(plans.appId, appId)).all();
    if (appPlans.some((p) => p.status === 'approved' || p.status === 'running'))
      throw appError(
        'UNAVAILABLE',
        'Wait for this app’s approved plan to finish before removing it.',
      );
    const planIds = new Set(appPlans.map((p) => p.id));
    const credentials = new Set(
      [app.ascCredentialId, app.playCredentialId].filter((id): id is string => Boolean(id)),
    );
    const queued = tx
      .select()
      .from(jobs)
      .where(inArray(jobs.status, ['queued', 'running']))
      .all();
    for (const job of queued) {
      const scope = JobScope.safeParse(job.payloadJson);
      const linked =
        scope.success &&
        (scope.data.appId === appId || (scope.data.planId && planIds.has(scope.data.planId)));
      const shared =
        scope.success && scope.data.credentialId && credentials.has(scope.data.credentialId);
      // Shared report jobs may have captured this app before awaiting a response.
      if (
        job.status === 'running' &&
        (linked || shared || job.type === 'brief.drafts' || job.type === 'crashes.sync')
      )
        throw appError(
          'UNAVAILABLE',
          'A background job is using this app. Try again when it finishes.',
        );
      if (linked && job.status === 'queued') tx.delete(jobs).where(eq(jobs.id, job.id)).run();
    }
    // review_work also references plans without ON DELETE CASCADE; clear that
    // link first so SQLite can cascade the app's reviews and plans atomically.
    if (planIds.size)
      tx.update(reviewWork)
        .set({ planId: null })
        .where(inArray(reviewWork.planId, [...planIds]))
        .run();
    tx.delete(apps).where(eq(apps.id, appId)).run();
    for (const row of tx.select().from(settings).all()) {
      if (
        row.key.endsWith(`:${appId}`) ||
        row.key.endsWith(`.${appId}`) ||
        ['brief.latest', 'brief.prepared', 'recap.latest'].includes(row.key)
      ) {
        tx.delete(settings).where(eq(settings.key, row.key)).run();
      } else if (row.key === 'brief.rules') {
        const rules = BriefRulesSchema.safeParse(row.valueJson);
        if (rules.success)
          tx.update(settings)
            .set({
              valueJson: {
                ...rules.data,
                mutedApps: rules.data.mutedApps.filter((m) => m.appId !== appId),
              },
            })
            .where(eq(settings.key, row.key))
            .run();
      }
    }
    tx.insert(auditLog)
      .values({
        actor: 'user',
        action: 'app.removed',
        target: appId,
        payloadJson: { name: app.name },
        resultJson: { removed: true },
      })
      .run();
  });
}
