// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import type { CommandRunView } from '@daybreak/contracts';
import { useCommandOutput } from '../../lib/command-output';
import { CommandCard } from './CommandCard';

const APP = '00000000-0000-4000-8000-000000000001';
const PLAN = '00000000-0000-4000-8000-0000000000a1';
const base: CommandRunView = {
  id: 'step-1',
  turnId: 'turn-1',
  appId: APP,
  appName: 'Fernly',
  label: null,
  argv: ['bundle', 'exec', 'fastlane', 'ios', 'beta'],
  cwd: 'ios',
  timeoutMinutes: 30,
  reason: 'Upload the fixed build to TestFlight',
  planId: PLAN,
  withUncommitted: false,
  keepChanges: false,
  status: 'waiting',
  result: null,
};
const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((c) => c.clear());
});

function setup(run: CommandRunView, planStatus = 'draft') {
  const invoke = vi.fn(async (channel: string, input: { command?: object }) =>
    channel === 'plans.get'
      ? { ok: true, data: { id: PLAN, status: planStatus, steps: [] } }
      : channel === 'apps.saveCommand'
        ? { ok: true, data: { id: 'x', appId: APP, updatedAt: 1, ...input.command } }
        : channel === 'commands.stop'
          ? { ok: true, data: { stopped: true } }
          : { ok: true, data: { id: PLAN, status: 'approved', steps: [] } },
  );
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const r = render(
    <QueryClientProvider client={client}>
      <CommandCard run={run} />
    </QueryClientProvider>,
  );
  return { ...r, invoke };
}

it('asks before running an unlisted command, runs it from the keyboard, and passes axe', async () => {
  const { container, invoke } = setup(base);
  const user = userEvent.setup();
  const card = await screen.findByRole('region', {
    name: 'Command: bundle exec fastlane ios beta',
  });
  expect(card.textContent).toContain('Why: Upload the fixed build to TestFlight');
  const run = await screen.findByRole('button', { name: 'Run' });
  run.focus();
  fireEvent.focus(run);
  expect(
    screen
      .getAllByRole('tooltip', { hidden: true })
      .find((t) => t.textContent === 'Run it this once')
      ?.hasAttribute('data-open'),
  ).toBe(true);
  await user.keyboard('{Escape}');
  await user.keyboard('{Enter}');
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('plans.approve', { planId: PLAN }));
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('“Always allow” adds the command to the list, then runs it', async () => {
  const { invoke } = setup(base);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Always allow' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('apps.saveCommand', {
      appId: APP,
      id: null,
      command: expect.objectContaining({ argv: base.argv, cwd: 'ios', mode: 'auto' }),
    }),
  );
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('plans.approve', { planId: PLAN }));
});

it('streams output while running and can stop it', async () => {
  const { invoke } = setup({ ...base, planId: null, status: 'running', label: 'Analyze' });
  const user = userEvent.setup();
  act(() => useCommandOutput.getState().append('step-1', 'Analyzing fernly...\n'));
  expect((await screen.findByRole('log', { name: 'Command output' })).textContent).toContain(
    'Analyzing fernly',
  );
  await user.click(screen.getByRole('button', { name: 'Stop' }));
  expect(invoke).toHaveBeenCalledWith('commands.stop', { runId: 'step-1' });
});

it('shows a finished run’s exit code and duration', () => {
  setup({
    ...base,
    id: 'done-1',
    planId: null,
    status: 'failed',
    result: {
      exitCode: 1,
      timedOut: false,
      stopped: false,
      durationMs: 4200,
      tail: '2 issues found',
    },
  });
  expect(screen.getByRole('status').textContent).toContain('Failed · Exit code 1 · 4 s');
  expect(screen.getByRole('log').textContent).toBe('2 issues found');
  expect(screen.queryByRole('button')).toBeNull();
});

it('lists the files a kept run changed', () => {
  setup({
    ...base,
    id: 'kept-1',
    planId: null,
    status: 'passed',
    keepChanges: true,
    result: {
      exitCode: 0,
      timedOut: false,
      stopped: false,
      durationMs: 900,
      tail: 'Formatted 7 files',
      changedFiles: ['a.dart', 'b.dart', 'c.dart', 'd.dart', 'e.dart', 'f.dart', 'g.dart'],
    },
  });
  expect(screen.getByText('Changed 7 files')).toBeTruthy();
  expect(screen.getByText('a.dart')).toBeTruthy();
  expect(screen.getByText('and 1 more')).toBeTruthy();
  expect(screen.queryByText('g.dart')).toBeNull();
});
