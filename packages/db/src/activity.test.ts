import { expect, it } from 'vitest';
import { openDatabase } from './open';
import { createActivityRepo } from './repos/activity';
import { claimNextJob, enqueueJob, failJob, completeJob } from './repos/jobs';

it('records lifecycle timestamps and retries reads without losing failures or duplicating queued work', async () => {
  const { db, close } = await openDatabase(':memory:');
  try {
    const repo = createActivityRepo(db);
    const id = enqueueJob(db, {
      type: 'reviews.sync',
      payload: { appId: 'app', token: 'private' },
      dedupeKey: 'reviews.sync:app',
      maxAttempts: 1,
      runAt: 10,
    });
    const job = claimNextJob(db, 'worker', 20);
    expect(job?.startedAt).toBe(20);
    if (!job) throw new Error('Missing job');
    failJob(db, job, 'private error', 30, 'AUTH_EXPIRED');
    expect(repo.counts()).toEqual({ failed: 1, queued: 0, running: 0 });
    const retryId = repo.retry(id);
    expect(retryId).not.toBe(id);
    expect(repo.retry(id)).toBe(retryId);
    expect(repo.recent().find((j) => j.id === id)).toMatchObject({
      status: 'dead',
      finishedAt: 30,
      lastErrorCode: 'AUTH_EXPIRED',
    });
    expect(repo.recent().find((j) => j.id === retryId)?.payloadJson).toEqual({ appId: 'app' });
    const next = claimNextJob(db, 'worker', Date.now() + 1000);
    if (!next) throw new Error('Missing retry');
    completeJob(db, next.id, 40);
    expect(repo.recent().find((j) => j.id === next.id)).toMatchObject({
      status: 'done',
      finishedAt: 40,
      lastError: null,
    });
    const write = enqueueJob(db, {
      type: 'plan.apply',
      payload: { planId: 'plan' },
      dedupeKey: 'plan:plan',
    });
    const writeJob = claimNextJob(db, 'worker', Date.now() + 1000);
    if (!writeJob) throw new Error('Missing write');
    completeJob(db, writeJob.id);
    expect(() => repo.retry(write)).toThrow('Only read-only sync');
  } finally {
    close();
  }
});
