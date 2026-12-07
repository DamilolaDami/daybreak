// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import type { App } from '@daybreak/contracts';
import { TestCommandSection } from './TestCommand';

const app = { id: '00000000-0000-4000-8000-000000000001', name: 'Fernly', repoPath: '/x' } as App;
const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((c) => c.clear());
});

function setup(initial: unknown = null) {
  const invoke = vi.fn(async (channel: string, input: { testCommand?: unknown }) =>
    channel === 'apps.testCommand'
      ? { ok: true, data: { testCommand: initial } }
      : { ok: true, data: { testCommand: input.testCommand ?? null } },
  );
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const r = render(
    <QueryClientProvider client={client}>
      <TestCommandSection app={app} />
    </QueryClientProvider>,
  );
  return { ...r, invoke };
}

it('sets up a quoted command from the keyboard, validates it, and passes axe', async () => {
  const { container, invoke } = setup();
  const user = userEvent.setup();
  await screen.findByText(/Not set: fix branches are committed without running tests/);
  const setUp = screen.getByRole('button', { name: 'Set up' });
  setUp.focus();
  await user.keyboard('{Enter}');
  const form = screen.getByRole('form', { name: 'Test command' });
  const command = within(form).getByRole('textbox', { name: 'Command' });
  expect(document.activeElement).toBe(command);
  await user.click(within(form).getByRole('button', { name: 'Save' }));
  expect(command.getAttribute('aria-invalid')).toBe('true');

  await user.type(command, 'xcodebuild test -scheme "Fernly App"');
  await user.type(within(form).getByRole('textbox', { name: 'Run in folder' }), 'ios');
  await user.selectOptions(
    within(form).getByRole('combobox', { name: 'Stop the tests after' }),
    '20',
  );
  command.focus();
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('apps.setTestCommand', {
      appId: app.id,
      testCommand: {
        argv: ['xcodebuild', 'test', '-scheme', 'Fernly App'],
        cwd: 'ios',
        timeoutMinutes: 20,
      },
    }),
  );
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('shows a saved command, refuses a folder outside the repo, and removes it', async () => {
  const { invoke } = setup({ argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 10 });
  const user = userEvent.setup();
  expect((await screen.findByText('flutter test')).tagName).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Edit' }));
  const form = screen.getByRole('form', { name: 'Test command' });
  const folder = within(form).getByRole('textbox', { name: 'Run in folder' });
  await user.type(folder, '../other');
  await user.click(within(form).getByRole('button', { name: 'Save' }));
  expect(folder.getAttribute('aria-invalid')).toBe('true');
  expect(invoke).not.toHaveBeenCalledWith('apps.setTestCommand', expect.anything());
  await user.click(within(form).getByRole('button', { name: 'Cancel' }));

  await user.click(screen.getByRole('button', { name: 'Remove' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('apps.setTestCommand', {
      appId: app.id,
      testCommand: null,
    }),
  );
});
