// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { Memory, MemoryProposal } from '@daybreak/contracts';
import { AgentMemory } from './AgentMemory';
import { MemoryCard } from '../agent/MemoryCard';
import { useAgent } from '../../lib/agent-store';

const APP = '00000000-0000-4000-8000-000000000001';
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

const note = (over: Partial<Memory>): Memory => ({
  id: '00000000-0000-4000-8000-0000000000a1',
  appId: null,
  text: 'Reply warmly, never promise dates',
  source: 'user',
  createdAt: 1,
  updatedAt: Date.UTC(2026, 11, 5),
  ...over,
});

function setup(ui: React.ReactNode, memories: Memory[] = []) {
  let saved = [...memories];
  const invoke = vi.fn(async (channel: string, input: Record<string, unknown>) => {
    if (channel === 'apps.list') return { ok: true, data: [{ id: APP, name: 'Fernly' }] };
    if (channel === 'memory.list') return { ok: true, data: { memories: saved } };
    if (channel === 'memory.save') {
      const m = note({ id: '00000000-0000-4000-8000-0000000000b2', ...input } as Partial<Memory>);
      saved = [m, ...saved];
      return { ok: true, data: m };
    }
    if (channel === 'memory.delete') {
      saved = saved.filter((m) => m.id !== input.id);
      return { ok: true, data: { ok: true } };
    }
    return { ok: false, error: { code: 'NOT_FOUND', message: `no ${channel}` } };
  });
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const result = render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return { ...result, invoke };
}

it('adds a note for one app from the keyboard, validates it, and passes axe', async () => {
  const { container, invoke } = setup(<AgentMemory />);
  const user = userEvent.setup();
  expect(await screen.findByText('No notes yet')).toBeTruthy();

  screen.getByRole('button', { name: 'Add note' }).focus();
  await user.keyboard('{Enter}');
  const dialog = await screen.findByRole('dialog', { name: 'Add a note' });
  const field = within(dialog).getByRole('textbox', { name: /Note/ });
  await user.click(within(dialog).getByRole('button', { name: 'Save note' }));
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(invoke).not.toHaveBeenCalledWith('memory.save', expect.anything());

  await user.type(field, 'Never discount the yearly plan');
  await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Applies to' }), APP);
  field.focus();
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('memory.save', {
      appId: APP,
      text: 'Never discount the yearly plan',
      source: 'user',
    }),
  );
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('deletes a note only after confirming, and the icon buttons have names', async () => {
  const { invoke } = setup(<AgentMemory />, [note({ appId: APP, source: 'agent' })]);
  const user = userEvent.setup();
  expect(await screen.findByText('Reply warmly, never promise dates')).toBeTruthy();
  expect(screen.getByText(/Fernly · Suggested by the agent/)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Delete note' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this note?' });
  await user.click(within(dialog).getByRole('button', { name: 'Keep note' }));
  expect(invoke).not.toHaveBeenCalledWith('memory.delete', expect.anything());
  await user.click(screen.getByRole('button', { name: 'Delete note' }));
  await user.click(
    within(await screen.findByRole('dialog', { name: 'Delete this note?' })).getByRole('button', {
      name: 'Delete note',
    }),
  );
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('memory.delete', {
      id: '00000000-0000-4000-8000-0000000000a1',
    }),
  );
});

it('saves a suggested note only when the user clicks Save', async () => {
  const proposal: MemoryProposal = {
    id: '00000000-0000-4000-8000-0000000000c3',
    appId: APP,
    appName: 'Fernly',
    text: 'Never discount the yearly plan',
    reason: 'You said this twice',
  };
  const setMemoryState = vi.fn();
  useAgent.setState({ setMemoryState });
  const { container, invoke } = setup(<MemoryCard proposal={proposal} state="open" />);
  const user = userEvent.setup();
  expect(screen.getByText('Remember for Fernly')).toBeTruthy();
  expect(invoke).not.toHaveBeenCalledWith('memory.save', expect.anything());
  screen.getByRole('button', { name: 'Save note' }).focus();
  await user.keyboard(' ');
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('memory.save', {
      appId: APP,
      text: 'Never discount the yearly plan',
      source: 'agent',
    }),
  );
  await waitFor(() => expect(setMemoryState).toHaveBeenCalledWith(proposal.id, 'saved'));
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
