// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import type { Output } from '@daybreak/contracts';
import { pullRequestPlan, shipPlan } from '../../demo/ship-pr';
import { PlanDetail } from './PlanDetail';

type Plan = Output<'plans.get'>;
const state = vi.hoisted(() => ({ plan: null as unknown, approve: vi.fn(async () => ({})) }));
const mutation = () => ({ mutateAsync: vi.fn(async () => ({})), isPending: false });

vi.mock('../../lib/ipc', async (original) => ({
  ...(await original<object>()),
  usePlan: () => ({ data: state.plan, isError: false }),
  usePlanAction: () => ({
    approve: { mutateAsync: state.approve, isPending: false },
    retry: mutation(),
    discard: mutation(),
    setSkipped: mutation(),
    skipFailed: mutation(),
  }),
  useApps: () => ({ data: [] }),
}));
vi.mock('./plan-app', () => ({
  PlanAppIcon: () => null,
  useAppLookup: () => () => null,
}));
afterEach(() => {
  cleanup();
  state.approve.mockClear();
});

const show = (plan: Plan) => {
  state.plan = plan;
  return render(<PlanDetail planId={plan.id} />);
};

it('shows a ship plan as numbered steps and confirms the submit step in place', async () => {
  const user = userEvent.setup();
  const { container } = show(shipPlan);
  const steps = within(screen.getByRole('region', { name: 'Steps, in order' })).getAllByRole(
    'listitem',
  );
  expect(steps).toHaveLength(5);
  expect(steps[0]?.textContent).toContain('Step 1');
  // Steps that depend on each other can't be ticked off one by one.
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  expect(screen.getByRole('region', { name: 'What happens' }).textContent).toContain(
    'waits for Apple',
  );

  const go = screen.getByRole('button', { name: 'Build, upload and submit' });
  expect(go.getAttribute('aria-disabled')).toBe('true');
  await user.click(go);
  expect(state.approve).not.toHaveBeenCalled();

  const confirm = screen.getByRole('checkbox', { name: /Yes, submit 1\.8\.0 for App Review/ });
  confirm.focus();
  await user.keyboard(' ');
  const ready = screen.getByRole('button', { name: 'Build, upload and submit' });
  expect(ready.getAttribute('aria-disabled')).toBeNull();
  ready.focus();
  await user.keyboard('{Enter}');
  expect(state.approve).toHaveBeenCalledWith({
    planId: shipPlan.id,
    confirmDestructive: [shipPlan.steps[4]?.id],
  });

  const { violations } = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  expect(violations.map((v) => v.id)).toEqual([]);
});

it('approves a plan with nothing to confirm in one press, with a verb that says what happens', async () => {
  const user = userEvent.setup();
  show(pullRequestPlan);
  await user.click(screen.getByRole('button', { name: 'Push and open pull request' }));
  expect(state.approve).toHaveBeenCalledWith({
    planId: pullRequestPlan.id,
    confirmDestructive: [],
  });
});

it('lets each change of a batch be left out', () => {
  const [first] = pullRequestPlan.steps;
  if (!first) throw new Error('fixture has a step');
  show({
    ...pullRequestPlan,
    kind: 'github_issues',
    steps: [0, 1].map((n) => ({
      ...first,
      id: `${n}`.repeat(8),
      ordinal: n,
      title: `Issue ${n}`,
    })),
  });
  expect(screen.getByRole('checkbox', { name: 'Issue 0' })).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Issue 1' })).toBeTruthy();
  expect(screen.getByText('2 of 2 changes selected')).toBeTruthy();
});

it('shows a running plan’s waiting step and a finished step’s result', () => {
  show({
    ...shipPlan,
    status: 'running',
    steps: shipPlan.steps.map((s, i) => ({
      ...s,
      status: i < 2 ? 'done' : i === 2 ? 'running' : 'pending',
      ...(i === 1 ? { result: { buildNumber: '87' } } : {}),
    })),
  } as Plan);
  expect(screen.getByText('Step 3 of 5…')).toBeTruthy();
  expect(screen.getByText(/Waiting for Apple\. You can close this/)).toBeTruthy();
  expect(screen.getByText('Build 87')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Build, upload/ })).toBeNull();
});
