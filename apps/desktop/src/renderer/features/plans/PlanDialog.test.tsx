// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { Button } from '@daybreak/ui';
import { useUi } from '../../lib/ui-store';
import { PlanDialog } from './PlanDialog';

vi.mock('./PlanDetail', () => ({
  PlanDetail: ({ planId }: { planId: string }) => (
    <div>
      <p>Plan {planId}</p>
      <Button>Approve changes</Button>
    </div>
  ),
}));
vi.mock('../../lib/ipc', () => ({
  usePlans: () => ({ isPending: false, isError: false, data: [], refetch: vi.fn() }),
}));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
afterEach(() => {
  cleanup();
  useUi.setState({ planDialogOpen: false, selectedPlanId: null, view: 'brief' });
});
it('opens from chat without changing the current page, focuses content, and closes on Escape', async () => {
  useUi.setState({ view: 'reviews' });
  useUi.getState().openPlan('plan-1');
  const { container } = render(<PlanDialog />);
  expect(useUi.getState().view).toBe('reviews');
  const dialog = screen.getByRole('dialog', { name: 'Review plan' });
  expect(dialog.className).toContain('1120px');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Approve changes' }));
  const { violations } = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(violations.map((v) => v.id)).toEqual([]);
  fireEvent(dialog, new Event('cancel', { bubbles: false, cancelable: true }));
  expect(useUi.getState().planDialogOpen).toBe(false);
  expect(useUi.getState().view).toBe('reviews');
});
it('keeps the plan when closed and reopens it by keyboard', async () => {
  const user = userEvent.setup();
  render(
    <>
      <Button onClick={() => useUi.getState().openPlan('plan-1')}>Review plan</Button>
      <PlanDialog />
    </>,
  );
  await user.tab();
  await user.keyboard('{Enter}');
  await user.click(screen.getByRole('button', { name: 'Close plan' }));
  expect(useUi.getState().selectedPlanId).toBe('plan-1');
  screen.getByRole('button', { name: 'Review plan' }).focus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('dialog')).toBeTruthy();
});
