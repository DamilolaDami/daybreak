// @vitest-environment jsdom
import { cleanup, within, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, AppSettingsPatchSchema } from '@daybreak/contracts';
import { BehaviorSettings } from './BehaviorSettings';
import { AgentDefaults } from './AgentDefaults';
import { useAgent } from '../../lib/agent-store';
const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((c) => c.clear());
  useAgent.setState({ defaultEngine: 'claude' });
});
function setup(component: 'behavior' | 'agent', supported = true) {
  let settings = { ...DEFAULT_SETTINGS, spentMicros: 0, monthStart: 0 };
  const invoke = vi.fn(async (channel: string, input: unknown) => {
    if (channel === 'app.info') return { ok: true, data: { loginItemSupported: supported } };
    if (channel === 'settings.update')
      settings = { ...settings, ...AppSettingsPatchSchema.parse(input) };
    return { ok: true, data: settings };
  });
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const result = render(
    <QueryClientProvider client={client}>
      {component === 'behavior' ? <BehaviorSettings /> : <AgentDefaults />}
    </QueryClientProvider>,
  );
  return { ...result, invoke };
}
it('saves startup, close, sync and quiet hours from keyboard controls and passes axe', async () => {
  const { container, invoke } = setup('behavior');
  const user = userEvent.setup();
  const login = await screen.findByRole('switch', { name: 'Launch Daybreak at login' });
  await waitFor(() => expect(login).toHaveProperty('disabled', false));
  login.focus();
  await user.keyboard(' ');
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('settings.update', { launchAtLogin: true }),
  );
  const close = screen.getByRole('combobox', { name: 'Window close behavior' });
  await waitFor(() => expect(close).toHaveProperty('disabled', false));
  await user.selectOptions(close, 'minimize');
  await waitFor(() => expect(close).toHaveProperty('disabled', false));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Review sync frequency' }), '15');
  await waitFor(() => expect(close).toHaveProperty('disabled', false));
  await user.click(screen.getByRole('switch', { name: 'Enable quiet hours' }));
  const start = screen.getByRole('combobox', { name: 'Quiet hours start' });
  await waitFor(() => expect(start).toHaveProperty('disabled', false));
  await user.selectOptions(start, '1260');
  expect(invoke).toHaveBeenCalledWith('settings.update', { closeBehavior: 'minimize' });
  expect(invoke).toHaveBeenCalledWith('settings.update', { reviewSyncMinutes: 15 });
  expect(invoke).toHaveBeenCalledWith('settings.update', { quietHoursStart: 1260 });
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
it('keeps login registration disabled in development', async () => {
  setup('behavior', false);
  const login = await screen.findByRole('switch', { name: 'Launch Daybreak at login' });
  expect(login).toHaveProperty('disabled', true);
});
it('saves the chat agent without resetting a chat in progress, saves models on Enter and validates them', async () => {
  const { container, invoke } = setup('agent');
  const user = userEvent.setup();
  useAgent.setState({
    engine: 'claude',
    threadId: 'existing',
    pending: false,
    messages: [{ id: 'm1', role: 'user', engine: 'claude', parts: [] }],
  });
  const group = await screen.findByRole('radiogroup', { name: 'Agent for chats' });
  await user.click(within(group).getByRole('radio', { name: 'Codex' }));
  await waitFor(() => expect(useAgent.getState().defaultEngine).toBe('codex'));
  expect(useAgent.getState().threadId).toBe('existing');
  expect(useAgent.getState().engine).toBe('claude');
  expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
  const model = screen.getByRole('textbox', { name: 'Codex model' });
  await user.type(model, 'custom-model{Enter}');
  expect(invoke).toHaveBeenCalledWith('settings.update', { codexModel: 'custom-model' });
  await user.type(screen.getByRole('textbox', { name: 'Claude model' }), 'bad model');
  expect(screen.getByRole('textbox', { name: 'Claude model' }).getAttribute('aria-invalid')).toBe(
    'true',
  );
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
  useAgent.getState().reset();
  expect(useAgent.getState().engine).toBe('codex');
});

it('switches an empty chat to the chosen agent straight away', async () => {
  setup('agent');
  const user = userEvent.setup();
  useAgent.setState({ engine: 'claude', defaultEngine: 'claude', pending: false, messages: [] });
  const group = await screen.findByRole('radiogroup', { name: 'Agent for chats' });
  await user.click(within(group).getByRole('radio', { name: 'Codex' }));
  expect(useAgent.getState().engine).toBe('codex');
});
