// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { App } from '@daybreak/contracts';
import { CommandsDialog } from './CommandsDialog';

const app = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Fernly',
  repoPath: '/code/fernly',
} as App;
const analyze = {
  id: '00000000-0000-4000-8000-0000000000c1',
  appId: app.id,
  label: 'Analyze',
  argv: ['flutter', 'analyze'],
  cwd: '',
  timeoutMinutes: 5,
  mode: 'auto',
  env: {},
  updatedAt: 1,
};
const tests = {
  label: 'Tests',
  argv: ['flutter', 'test'],
  cwd: '',
  timeoutMinutes: 10,
  mode: 'auto',
  env: {},
  source: 'pubspec.yaml',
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
  const invoke = vi.fn(async (channel: string, input: { command?: object }) =>
    channel === 'apps.commands'
      ? { ok: true, data: { commands: [analyze], suggestions: [tests] } }
      : channel === 'apps.releaseBuilds'
        ? { ok: true, data: { builds: { app_store: null, google_play: null }, suggestions: [] } }
        : channel === 'apps.saveCommand'
          ? { ok: true, data: { ...analyze, ...input.command } }
          : { ok: true, data: { ok: true } },
  );
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const onClose = vi.fn();
  const result = render(
    <QueryClientProvider client={client}>
      <CommandsDialog app={app} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { ...result, invoke, onClose };
}

it('adds a suggestion, edits a mode and removes a command from the keyboard, and passes axe', async () => {
  const { container, invoke } = setup();
  const user = userEvent.setup();
  const dialog = await screen.findByRole('dialog', { name: 'Commands for Fernly' });
  const found = await within(dialog).findByRole('region', { name: 'Found in your repo' });

  const add = within(found).getByRole('button', { name: 'Add' });
  add.focus();
  fireEvent.focus(add);
  const tip = () =>
    screen
      .getAllByRole('tooltip', { hidden: true })
      .find((t) => t.textContent === 'Add it as “Runs without asking”');
  expect(tip()?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('apps.saveCommand', {
      appId: app.id,
      id: null,
      command: {
        label: 'Tests',
        argv: ['flutter', 'test'],
        cwd: '',
        timeoutMinutes: 10,
        mode: 'auto',
        env: {},
      },
    }),
  );

  await user.click(within(dialog).getByRole('button', { name: 'Edit' }));
  const edit = within(dialog).getByRole('form', { name: 'Edit Analyze' });
  expect(document.activeElement).toBe(within(edit).getByRole('textbox', { name: 'Command' }));
  await user.selectOptions(
    within(edit).getByRole('combobox', { name: 'When the agent asks' }),
    'ask',
  );
  await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith(
      'apps.saveCommand',
      expect.objectContaining({
        id: analyze.id,
        command: expect.objectContaining({ mode: 'ask' }),
      }),
    ),
  );
  await waitFor(() => expect(within(dialog).queryByRole('form')).toBeNull());

  within(dialog).getByRole('button', { name: 'Remove' }).focus();
  await user.keyboard(' ');
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('apps.removeCommand', { appId: app.id, id: analyze.id }),
  );
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('validates a new command and closes on Escape', async () => {
  const { invoke, onClose } = setup();
  const user = userEvent.setup();
  const dialog = await screen.findByRole('dialog', { name: 'Commands for Fernly' });
  expect(within(dialog).queryByRole('form')).toBeNull();
  await user.click(within(dialog).getByRole('button', { name: 'Add command' }));
  const form = within(dialog).getByRole('form', { name: 'Add a command' });
  await user.type(within(form).getByRole('textbox', { name: 'Run in folder' }), '../x');
  await user.click(within(form).getByRole('button', { name: 'Add command' }));
  expect(within(form).getByRole('textbox', { name: 'Command' }).getAttribute('aria-invalid')).toBe(
    'true',
  );
  expect(invoke).not.toHaveBeenCalledWith('apps.saveCommand', expect.anything());
  dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
  expect(onClose).toHaveBeenCalled();
});

it('edits a command’s variables from the keyboard and refuses a blocked one', async () => {
  const { invoke } = setup();
  const user = userEvent.setup();
  const dialog = await screen.findByRole('dialog', { name: 'Commands for Fernly' });
  const edit = await within(dialog).findByRole('button', { name: 'Edit' });
  edit.focus();
  await user.keyboard('{Enter}');
  const form = within(dialog).getByRole('form', { name: 'Edit Analyze' });
  const vars = within(form).getByRole('textbox', { name: 'Variables' });

  await user.type(vars, 'DYLD_INSERT_LIBRARIES=x');
  await user.click(within(form).getByRole('button', { name: 'Save changes' }));
  expect(vars.getAttribute('aria-invalid')).toBe('true');
  expect(invoke).not.toHaveBeenCalledWith('apps.saveCommand', expect.anything());

  await user.clear(vars);
  await user.type(vars, 'FLUTTER_ENV=ci');
  await user.click(within(form).getByRole('button', { name: 'Save changes' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('apps.saveCommand', {
      appId: app.id,
      id: analyze.id,
      command: expect.objectContaining({
        argv: ['flutter', 'analyze'],
        env: { FLUTTER_ENV: 'ci' },
      }),
    }),
  );
});
