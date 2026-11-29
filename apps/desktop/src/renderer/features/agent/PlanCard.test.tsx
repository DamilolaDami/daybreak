// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { PlanSchema, type PlanStatus, type AppEvent } from '@daybreak/contracts';
import { useAppEvents } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { PlanCard } from './PlanCard';

const ID = '11111111-1111-4111-8111-111111111111';
const proposal = {
  id: ID,
  title: 'Update listing',
  appName: 'My app',
  summary: 'Update the subtitle',
};
const clients: QueryClient[] = [];
function setup(status: PlanStatus = 'draft', unavailable = false) {
  let currentStatus = status;
  let emit: (event: AppEvent) => void = () => undefined;
  const invoke = vi.fn(async () =>
    unavailable
      ? { ok: false, error: { code: 'NOT_FOUND', message: 'Plan unavailable' } }
      : {
          ok: true,
          data: PlanSchema.parse({
            id: ID,
            appId: ID,
            kind: 'listing',
            title: 'Update listing',
            goal: 'Better subtitle',
            status: currentStatus,
            steps: [],
            confirmedDestructive: [],
            createdAt: 1,
            approvedAt: null,
          }),
        },
  );
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: {
      invoke,
      onEvent: (callback: (event: AppEvent) => void) => {
        emit = callback;
        return () => undefined;
      },
    },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  clients.push(client);
  function Card() {
    useAppEvents();
    return <PlanCard plan={proposal} />;
  }
  const rendered = render(
    <QueryClientProvider client={client}>
      <Card />
    </QueryClientProvider>,
  );
  return {
    ...rendered,
    update: (status: PlanStatus) => {
      currentStatus = status;
      act(() => emit({ type: 'plans.changed', planId: ID }));
    },
  };
}
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  useUi.setState({ planDialogOpen: false, selectedPlanId: null });
});

it('updates the CTA through approval, progress and completion events', async () => {
  const user = userEvent.setup();
  const { update, container } = setup();
  await screen.findByRole('button', { name: 'Review plan' });
  update('approved');
  await screen.findByRole('button', { name: 'View progress' });
  update('running');
  await screen.findByText('Applying');
  update('succeeded');
  const results = await screen.findByRole('button', { name: 'View results' });
  expect(screen.queryByRole('button', { name: 'Review plan' })).toBeNull();
  expect(screen.getByText('Applied')).toBeTruthy();
  await user.tab();
  expect(document.activeElement).toBe(results);
  const tipId = results.getAttribute('aria-describedby');
  const tip = tipId ? document.getElementById(tipId) : null;
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
  await user.keyboard('{Enter}');
  expect(useUi.getState()).toMatchObject({ planDialogOpen: true, selectedPlanId: ID });
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it.each([
  ['succeeded', 'View results'],
  ['partial', 'Review issues'],
  ['failed', 'Review issues'],
  ['discarded', 'View plan'],
] satisfies [PlanStatus, string][])(
  'shows current actions when reopening a %s plan from saved chat',
  async (status, label) => {
    setup(status);
    await screen.findByRole('button', { name: label });
    expect(screen.queryByRole('button', { name: 'Review plan' })).toBeNull();
  },
);

it('does not invent draft status while loading or when the plan cannot be fetched', async () => {
  setup('succeeded', true);
  expect(screen.queryByRole('button', { name: 'Review plan' })).toBeNull();
  await screen.findByText('Couldn’t load current plan status');
  expect(screen.getByRole('button', { name: 'Open plan' })).toBeTruthy();
});
