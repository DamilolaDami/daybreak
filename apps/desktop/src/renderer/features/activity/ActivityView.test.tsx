// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { ActivityView } from './ActivityView';
const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((c) => c.clear());
});
const jobId = '00000000-0000-4000-8000-000000000001';
function setup(worker: 'ready' | 'unavailable' = 'ready') {
  const invoke = vi.fn(async (channel: string) => ({
    ok: true,
    data:
      channel === 'activity.snapshot'
        ? {
            worker,
            checkedAt: 200,
            data: {
              at: 100,
              counts: { running: 0, queued: 0, failed: 1 },
              jobs: [
                {
                  id: jobId,
                  title: 'Sync sales',
                  scope: 'My app',
                  status: 'dead',
                  attempts: 1,
                  maxAttempts: 1,
                  createdAt: 1,
                  startedAt: 2,
                  finishedAt: 3,
                  runAt: 1,
                  errorCode: 'AUTH_EXPIRED',
                  hasError: true,
                  canRetry: true,
                },
              ],
              connections: [
                {
                  id: 'sales:key',
                  source: 'sales',
                  scopeId: 'key',
                  label: 'My store',
                  detail: 'Sales reports',
                  status: 'error',
                  attemptedAt: 200,
                  lastSuccessAt: 100,
                  errorCode: 'AUTH_EXPIRED',
                  appId: null,
                  canCheck: true,
                },
              ],
            },
          }
        : { jobId },
  }));
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return {
    ...render(
      <QueryClientProvider client={client}>
        <ActivityView />
      </QueryClientProvider>,
    ),
    invoke,
  };
}
it('supports keyboard retries, connection checks, focus tooltip and Escape, and passes axe', async () => {
  const { container, invoke } = setup();
  const user = userEvent.setup();
  const retry = await screen.findByRole('button', { name: 'Retry sync' });
  retry.focus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('activity.retry', { jobId }));
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('tooltip')).toBeNull();
  screen.getByRole('button', { name: 'Connections' }).focus();
  await user.keyboard('{Enter}');
  const check = screen.getByRole('button', { name: 'Check now' });
  check.focus();
  await user.keyboard(' ');
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('activity.check', { source: 'sales', scopeId: 'key' }),
  );
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
it('shows stale data and prevents retries when the worker is unavailable', async () => {
  const { invoke } = setup('unavailable');
  const retry = await screen.findByRole('button', { name: 'Retry sync' });
  expect(screen.getByText(/Showing the last snapshot/)).toBeTruthy();
  await userEvent.click(retry);
  expect(invoke).not.toHaveBeenCalledWith('activity.retry', expect.anything());
});
