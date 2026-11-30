import { claimNextJob, completeJob, failJob, type DB, type Job } from '@daybreak/db';
import { toAppError } from '@daybreak/core';

/** Drains one durable queue at a time; waking it never starts a second drain. */
export function makeJobLoop(deps: {
  db: DB;
  workerId: string;
  handlers: Record<string, (payload: unknown) => Promise<void>>;
  afterComplete(job: Job): void;
}) {
  let running = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  async function tick() {
    if (running) return;
    running = true;
    if (timer) clearTimeout(timer);
    try {
      for (
        let job = claimNextJob(deps.db, deps.workerId);
        job;
        job = claimNextJob(deps.db, deps.workerId)
      ) {
        try {
          const handler = deps.handlers[job.type];
          if (!handler) throw new Error('No job handler');
          await handler(job.payloadJson);
          completeJob(deps.db, job.id);
          deps.afterComplete(job);
        } catch (err) {
          const error = toAppError(err);
          failJob(deps.db, job, error.message, Date.now(), error.code);
        }
      }
    } finally {
      running = false;
      timer = setTimeout(() => void tick(), 5000);
    }
  }
  return {
    wake: () => {
      if (!running) void tick();
    },
  };
}
