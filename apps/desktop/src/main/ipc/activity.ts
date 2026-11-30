import { ActivityDataSchema, type ActivityData } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { InternalChannel, WorkerChannel } from '../../shared/worker-protocol';
import type { Handlers } from './register';

export function buildActivityHandlers(
  worker: {
    isReady(): boolean;
    call(channel: InternalChannel | WorkerChannel, input: unknown): Promise<unknown>;
  },
  timeoutMs = 5000,
): Pick<Handlers, 'activity.snapshot' | 'activity.retry' | 'activity.check'> {
  let cached: ActivityData | null = null;
  return {
    'activity.snapshot': async () => {
      if (!worker.isReady()) return { worker: 'unavailable', checkedAt: Date.now(), data: cached };
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([
          worker.call('activity.data', {}),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(appError('UNAVAILABLE', 'Worker did not respond')),
              timeoutMs,
            );
          }),
        ]);
        cached = ActivityDataSchema.parse(result);
        return { worker: 'ready', checkedAt: Date.now(), data: cached };
      } catch {
        return { worker: 'unresponsive', checkedAt: Date.now(), data: cached };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
    'activity.retry': async (input) => {
      if (!worker.isReady())
        throw appError(
          'UNAVAILABLE',
          'The background worker is unavailable. Restart Daybreak before retrying.',
        );
      const { contract } = await import('@daybreak/contracts');
      return contract['activity.retry'].output.parse(await worker.call('activity.retry', input));
    },
    'activity.check': async (input) => {
      if (!worker.isReady())
        throw appError(
          'UNAVAILABLE',
          'The background worker is unavailable. Restart Daybreak before checking.',
        );
      const { contract } = await import('@daybreak/contracts');
      return contract['activity.check'].output.parse(await worker.call('activity.check', input));
    },
  };
}
