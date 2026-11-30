import { count, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { appError } from '@daybreak/core';
import type { DB } from '../open';
import { jobs } from '../schema';
import { enqueueJob } from './jobs';

const READ_JOBS = new Set(['reviews.sync', 'sales.sync', 'crashes.sync', 'aso.sync']);
const Scope = z.object({
  appId: z.string().min(1).optional(),
  credentialId: z.string().min(1).optional(),
});
export const canRetryReadJob = (job: { type: string; status: string; attempts: number }) =>
  READ_JOBS.has(job.type) &&
  (job.status === 'dead' || job.status === 'done' || (job.status === 'queued' && job.attempts > 0));

export function createActivityRepo(db: DB) {
  return {
    recent: () =>
      db
        .select()
        .from(jobs)
        .orderBy(
          sql`case when ${jobs.status} = 'running' then 0 when ${jobs.status} = 'queued' then 1 else 2 end`,
          desc(
            sql`coalesce(${jobs.finishedAt}, ${jobs.startedAt}, ${jobs.createdAt}, ${jobs.runAt})`,
          ),
        )
        .limit(50)
        .all(),
    counts() {
      const rows = db
        .select({ status: jobs.status, count: count() })
        .from(jobs)
        .groupBy(jobs.status)
        .all();
      const n = (status: string) => rows.find((r) => r.status === status)?.count ?? 0;
      return { queued: n('queued'), running: n('running'), failed: n('dead') };
    },
    retry(jobId: string) {
      return db.transaction((tx) => {
        const job = tx.select().from(jobs).where(eq(jobs.id, jobId)).get();
        if (!job) throw appError('NOT_FOUND', 'This job no longer exists.');
        if (!canRetryReadJob(job))
          throw appError(
            'FORBIDDEN',
            'Only read-only sync jobs can be retried here. Open the plan to retry store changes.',
          );
        const payload = Scope.parse(job.payloadJson);
        const appScoped = job.type === 'reviews.sync' || job.type === 'aso.sync';
        const scope = appScoped ? payload.appId : payload.credentialId;
        if (!scope || !job.dedupeKey)
          throw appError(
            'INVALID_INPUT',
            'This older job cannot be safely retried. Use the connection’s Check now action.',
          );
        // Keep the historical failure. enqueueJob deduplicates concurrent retries.
        return enqueueJob(tx, {
          type: job.type,
          payload: appScoped ? { appId: scope } : { credentialId: scope },
          dedupeKey: job.dedupeKey,
          priority: job.priority,
          maxAttempts: job.maxAttempts,
        });
      });
    },
  };
}
