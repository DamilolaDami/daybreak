// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ScheduledPrompts } from './ScheduledPrompts';

const weekly = {
  id: '00000000-0000-4000-8000-0000000000d1',
  prompt: 'Draft replies to all 1–2★ reviews',
  appId: null,
  engine: 'claude',
  cadence: { every: 'week', weekday: 1, hour: 9 },
  enabled: true,
  createdAt: 1,
  lastRun: {
    at: Date.UTC(2026, 10, 30, 9),
    status: 'drafted',
    summary: 'Drafted 4 replies.',
    planIds: ['p1'],
  },
  nextRunAt: Date.UTC(2026, 11, 7, 9),
};
const clients: QueryClient[] = [];
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((c) => c.clear());
});

function setup() {
  const invoke = vi.fn(async (channel: string, input: { draft?: object }) => {
    if (channel === 'schedules.list') return { ok: true, data: { schedules: [weekly] } };
    if (channel === 'apps.list') return { ok: true, data: [] };
    if (channel === 'schedules.save')
      return { ok: true, data: { ...weekly, ...input.draft, id: weekly.id } };
    if (channel === 'schedules.runNow') return { ok: true, data: { started: true, reason: null } };
    return { ok: true, data: { ok: true } };
  });
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const result = render(
    <QueryClientProvider client={client}>
      <ScheduledPrompts />
    </QueryClientProvider>,
  );
  return { ...result, invoke };
}

it('lists a prompt with its schedule and last run, runs it now from the keyboard, and passes axe', async () => {
  const { container, invoke } = setup();
  const user = userEvent.setup();
  await screen.findByText('Draft replies to all 1–2★ reviews');
  expect(screen.getByText(/Every Monday at 9 AM · Every app · Left drafts 1 plan/)).toBeTruthy();

  const run = screen.getByRole('button', { name: 'Run now' });
  run.focus();
  fireEvent.focus(run);
  const tip = screen
    .getAllByRole('tooltip', { hidden: true })
    .find((t) => t.textContent === 'Run it now; it only drafts');
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Enter}');
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('schedules.runNow', { id: weekly.id }));
  expect(await screen.findByText('Started. Drafts will appear in Plans.')).toBeTruthy();
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('adds a weekday prompt and validates an empty one', async () => {
  const { invoke } = setup();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Add prompt' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add a scheduled prompt' });
  const submit = within(dialog).getByRole('button', { name: 'Add prompt' });
  await user.click(submit);
  expect(
    within(dialog)
      .getByRole('textbox', { name: /What should the agent do/ })
      .getAttribute('aria-invalid'),
  ).toBe('true');
  expect(invoke).not.toHaveBeenCalledWith('schedules.save', expect.anything());

  await user.type(
    within(dialog).getByRole('textbox', { name: /What should the agent do/ }),
    'Check crashes and draft a fix',
  );
  await user.selectOptions(within(dialog).getByRole('combobox', { name: 'How often' }), 'weekday');
  await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Time' }), '8');
  await user.click(submit);
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('schedules.save', {
      id: null,
      draft: {
        prompt: 'Check crashes and draft a fix',
        appId: null,
        engine: 'claude',
        cadence: { every: 'weekday', weekday: 1, hour: 8 },
        enabled: true,
      },
    }),
  );
});

it('asks before deleting, and Escape keeps the prompt', async () => {
  const { invoke } = setup();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Delete scheduled prompt' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this scheduled prompt?' });
  dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(invoke).not.toHaveBeenCalledWith('schedules.remove', expect.anything());

  await user.click(screen.getByRole('button', { name: 'Delete scheduled prompt' }));
  const again = await screen.findByRole('dialog', { name: 'Delete this scheduled prompt?' });
  await user.click(within(again).getByRole('button', { name: 'Delete scheduled prompt' }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('schedules.remove', { id: weekly.id }));
});
