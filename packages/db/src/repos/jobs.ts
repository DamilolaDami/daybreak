import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, lt, lte } from 'drizzle-orm';
import type { DB } from '../open';
import { jobs } from '../schema';

export type Job = typeof jobs.$inferSelect;

const LEASE_MS = 5 * 60_000;
const MAX_BACKOFF_MS = 6 * 60 * 60_000;

/**
 * Queue a job. With a `dedupeKey`, an already queued or running job with the
 * same key is reused (its id is returned) and pulled forward if `runAt` is
 * sooner, so "Sync now" on a job that is already waiting just runs it now.
 */
export function enqueueJob(
  db: DB,
  job: {
    type: string;
    payload?: unknown;
    runAt?: number;
    priority?: number;
    maxAttempts?: number;
    dedupeKey?: string;
  },
): string {
  const runAt = job.runAt ?? Date.now();
  return db.transaction((tx) => {
    if (job.dedupeKey) {
      const existing = tx
        .select()
        .from(jobs)
        .where(and(eq(jobs.dedupeKey, job.dedupeKey), inArray(jobs.status, ['queued', 'running'])))
        .get();
      if (existing) {
        if (existing.status === 'queued' && runAt < existing.runAt) {
          tx.update(jobs).set({ runAt }).where(eq(jobs.id, existing.id)).run();
        }
        return existing.id;
      }
    }
    const id = randomUUID();
    tx.insert(jobs)
      .values({
        id,
        createdAt: Date.now(),
        type: job.type,
        payloadJson: job.payload ?? null,
        runAt,
        priority: job.priority ?? 100,
        maxAttempts: job.maxAttempts ?? 5,
        dedupeKey: job.dedupeKey ?? null,
      })
      .run();
    return id;
  });
}

/** Keys of jobs that are queued or running, e.g. to show "Syncing…". */
export function activeJobKeys(db: DB): Set<string> {
  return new Set(
    db
      .select({ key: jobs.dedupeKey })
      .from(jobs)
      .where(inArray(jobs.status, ['queued', 'running']))
      .all()
      .flatMap((r) => (r.key ? [r.key] : [])),
  );
}

/** Lease the next ready job. Lower priority number runs first. */
export function claimNextJob(db: DB, workerId: string, now = Date.now()): Job | null {
  return db.transaction((tx) => {
    const job = tx
      .select()
      .from(jobs)
      .where(and(eq(jobs.status, 'queued'), lte(jobs.runAt, now)))
      .orderBy(asc(jobs.priority), asc(jobs.runAt))
      .limit(1)
      .get();
    if (!job) return null;
    const leased = {
      status: 'running' as const,
      startedAt: now,
      finishedAt: null,
      leasedBy: workerId,
      leaseUntil: now + LEASE_MS,
      attempts: job.attempts + 1,
    };
    tx.update(jobs).set(leased).where(eq(jobs.id, job.id)).run();
    return { ...job, ...leased };
  });
}

export function completeJob(db: DB, id: string, now = Date.now()): void {
  db.update(jobs)
    .set({
      status: 'done',
      leasedBy: null,
      leaseUntil: null,
      finishedAt: now,
      lastError: null,
      lastErrorCode: null,
    })
    .where(eq(jobs.id, id))
    .run();
}

/** Back off `2^attempts` minutes (capped at 6 h) until maxAttempts, then dead. */
export function failJob(
  db: DB,
  job: Job,
  error: string,
  now = Date.now(),
  errorCode?: string,
): 'queued' | 'dead' {
  const dead = job.attempts >= job.maxAttempts;
  const backoff = Math.min(2 ** job.attempts * 60_000, MAX_BACKOFF_MS);
  db.update(jobs)
    .set({
      status: dead ? 'dead' : 'queued',
      runAt: dead ? job.runAt : now + backoff,
      leasedBy: null,
      leaseUntil: null,
      lastError: error,
      lastErrorCode: errorCode ?? null,
      finishedAt: now,
    })
    .where(eq(jobs.id, job.id))
    .run();
  return dead ? 'dead' : 'queued';
}

/** Put jobs whose worker died back in the queue. Run on startup. */
export function reclaimExpiredLeases(db: DB, now = Date.now()): number {
  return db
    .update(jobs)
    .set({ status: 'queued', leasedBy: null, leaseUntil: null })
    .where(and(eq(jobs.status, 'running'), lt(jobs.leaseUntil, now)))
    .run().changes;
}
