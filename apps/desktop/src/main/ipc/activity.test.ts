import { afterEach, expect, it, vi } from 'vitest';
import { contract } from '@daybreak/contracts';
import { buildActivityHandlers } from './activity';

afterEach(() => vi.useRealTimers());
const data = { at: 10, jobs: [], connections: [], counts: { queued: 0, running: 0, failed: 0 } };
it('round trips snapshots and retains a visibly stale snapshot if the worker goes away', async () => {
  const worker = { isReady: vi.fn(() => true), call: vi.fn(async () => data) };
  const handlers = buildActivityHandlers(worker);
  const result = await handlers['activity.snapshot']({});
  expect(
    contract['activity.snapshot'].output.parse(JSON.parse(JSON.stringify(result))),
  ).toMatchObject({ worker: 'ready', data });
  worker.isReady.mockReturnValue(false);
  expect(await handlers['activity.snapshot']({})).toMatchObject({ worker: 'unavailable', data });
  await expect(
    handlers['activity.retry']({ jobId: '00000000-0000-4000-8000-000000000001' }),
  ).rejects.toThrow('unavailable');
  expect(worker.call).toHaveBeenCalledTimes(1);
});
it('bounds stalled worker checks and returns a responsive failure state', async () => {
  vi.useFakeTimers();
  const handlers = buildActivityHandlers(
    { isReady: () => true, call: () => new Promise(() => {}) },
    50,
  );
  const result = handlers['activity.snapshot']({});
  await vi.advanceTimersByTimeAsync(50);
  expect(await result).toMatchObject({ worker: 'unresponsive', data: null });
});
it('validates worker replies for retry and check', async () => {
  const jobId = '00000000-0000-4000-8000-000000000001';
  const worker = { isReady: () => true, call: vi.fn(async () => ({ jobId })) };
  const handlers = buildActivityHandlers(worker);
  expect(await handlers['activity.retry']({ jobId })).toEqual({ jobId });
  expect(await handlers['activity.check']({ source: 'reviews', scopeId: 'app' })).toEqual({
    jobId,
  });
  expect(
    contract['activity.check'].input.safeParse({ source: 'plan.apply', scopeId: 'plan' }).success,
  ).toBe(false);
});
