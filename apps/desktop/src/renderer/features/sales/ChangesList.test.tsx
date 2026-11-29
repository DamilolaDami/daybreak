// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import type { AppliedChange } from '@daybreak/contracts';
import { useUi } from '../../lib/ui-store';
import { ChangesList } from './ChangesList';
import { SalesChart } from './SalesChart';

afterEach(() => {
  cleanup();
  useUi.setState({ planDialogOpen: false, selectedPlanId: null });
});

const change = (over: Partial<AppliedChange>): AppliedChange => ({
  planId: 'p1',
  kind: 'listing',
  title: 'Update the EatWise listing (live)',
  at: Date.UTC(2026, 10, 20, 12),
  date: '2026-11-20',
  steps: 2,
  undoable: true,
  revertOf: null,
  ...over,
});

function setup(changes: AppliedChange[]) {
  const invoke = vi.fn(async (channel: string) =>
    channel === 'plans.revert' ? { ok: true, data: { id: 'undo-1' } } : { ok: true, data: [] },
  );
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  const r = render(
    <QueryClientProvider client={new QueryClient()}>
      <ChangesList changes={changes} />
    </QueryClientProvider>,
  );
  return { ...r, invoke };
}

it('drafts the undo by keyboard and opens it for approval', async () => {
  const { container, invoke } = setup([
    change({}),
    change({ planId: 'p2', kind: 'release', title: 'Prepare EatWise 2.1', undoable: false }),
  ]);
  const undo = screen.getByRole('button', { name: 'Undo' });
  expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
  const user = userEvent.setup();
  for (let i = 0; i < 10 && document.activeElement !== undo; i++) await user.tab();
  expect(document.activeElement).toBe(undo);
  // The tooltip says nothing changes yet, and shows on keyboard focus.
  expect((await screen.findByRole('tooltip', { hidden: true })).textContent).toContain(
    'Nothing changes until you approve it',
  );
  await user.keyboard('{Escape}');
  await user.keyboard('{Enter}');
  expect(invoke).toHaveBeenCalledWith('plans.revert', { planId: 'p1' });
  await vi.waitFor(() =>
    expect(useUi.getState()).toMatchObject({ planDialogOpen: true, selectedPlanId: 'undo-1' }),
  );
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('renders nothing without changes', () => {
  const { container } = setup([]);
  expect(container.textContent).toBe('');
});

it('marks your changes on the chart and reads them out', async () => {
  render(
    <SalesChart
      label="First-time downloads per day"
      points={[
        { date: '2026-11-19', value: 4 },
        { date: '2026-11-20', value: 9 },
      ]}
      format={String}
      markers={[{ date: '2026-11-20', label: 'Update the listing' }]}
    />,
  );
  const chart = screen.getByRole('img');
  expect(chart.getAttribute('aria-label')).toContain('1 day has one of your changes marked');
  expect(screen.getByText('Your changes')).toBeTruthy();
  const user = userEvent.setup();
  chart.focus();
  await user.keyboard('{End}');
  expect(screen.getByText(/You changed: Update the listing/)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Show as table' }));
  expect(screen.getByRole('columnheader', { name: 'Your changes' })).toBeTruthy();
});
