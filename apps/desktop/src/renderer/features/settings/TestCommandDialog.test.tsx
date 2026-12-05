// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { App } from '@daybreak/contracts';
import { TestCommandDialog } from './TestCommandDialog';

const app = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Fernly',
  repoPath: '/code/fernly',
} as App;
const clients: QueryClient[] = [];
beforeAll(() => {
  // jsdom has no modal dialogs; enough of one for open/close.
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

function setup(initial: unknown = null) {
  const invoke = vi.fn(async (channel: string, input: { testCommand?: unknown }) =>
    channel === 'apps.testCommand'
      ? { ok: true, data: { testCommand: initial } }
      : { ok: true, data: { testCommand: input.testCommand ?? null } },
  );
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const onClose = vi.fn();
  const result = render(
    <QueryClientProvider client={client}>
      <TestCommandDialog app={app} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { ...result, invoke, onClose };
}

it('saves a quoted command, folder and limit from the keyboard, and passes axe', async () => {
  const { container, invoke, onClose } = setup();
  const user = userEvent.setup();
  const dialog = await screen.findByRole('dialog', { name: 'Tests for Fernly' });
  const command = await within(dialog).findByRole('textbox', { name: 'Command' });
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  expect(command.getAttribute('aria-invalid')).toBe('true');

  await user.type(command, 'xcodebuild test -scheme "Fernly App"');
  await user.type(within(dialog).getByRole('textbox', { name: 'Run in folder' }), 'ios');
  await user.selectOptions(
    within(dialog).getByRole('combobox', { name: 'Stop the tests after' }),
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
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('rejects a folder outside the repo and can remove an existing command', async () => {
  const { invoke } = setup({ argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 10 });
  const user = userEvent.setup();
  const dialog = await screen.findByRole('dialog', { name: 'Tests for Fernly' });
  expect(
    ((await within(dialog).findByRole('textbox', { name: 'Command' })) as HTMLInputElement).value,
  ).toBe('flutter test');
  const folder = within(dialog).getByRole('textbox', { name: 'Run in folder' });
  await user.type(folder, '../other');
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  expect(folder.getAttribute('aria-invalid')).toBe('true');
  expect(invoke).not.toHaveBeenCalledWith('apps.setTestCommand', expect.anything());

  await user.click(within(dialog).getByRole('button', { name: 'Remove command' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('apps.setTestCommand', {
      appId: app.id,
      testCommand: null,
    }),
  );
});
