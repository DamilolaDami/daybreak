// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, AppSettingsPatchSchema } from '@daybreak/contracts';
import { SoundSettings } from './SoundSettings';

const play = vi.fn(async (..._args: unknown[]) => true);
vi.mock('../../lib/agent-sounds', () => ({
  playSound: (...args: unknown[]) => play(...args),
  SOUND_OPTIONS: [
    { value: 'off', label: 'Off' },
    { value: 'soft-chime', label: 'Soft chime' },
    { value: 'bright-chime', label: 'Bright chime' },
    { value: 'question', label: 'Question' },
  ],
}));
afterEach(cleanup);
it('saves separate choices, previews by keyboard, adjusts volume and passes axe', async () => {
  let settings = { ...DEFAULT_SETTINGS, spentMicros: 0, monthStart: 0 };
  const invoke = vi.fn(async (channel: string, input: unknown) => {
    if (channel === 'settings.update')
      settings = { ...settings, ...AppSettingsPatchSchema.parse(input) };
    return { ok: true, data: settings };
  });
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(
    <QueryClientProvider client={client}>
      <SoundSettings />
    </QueryClientProvider>,
  );
  const finish = await screen.findByRole('combobox', { name: 'Turn finished sound' });
  await user.selectOptions(finish, 'bright-chime');
  expect(invoke).toHaveBeenCalledWith('settings.update', { agentFinishedSound: 'bright-chime' });
  const preview = screen.getByRole('button', { name: 'Preview completion' });
  await waitFor(() => expect(finish).toHaveProperty('disabled', false));
  finish.focus();
  await user.tab();
  expect(document.activeElement).toBe(preview);
  const id = preview.getAttribute('aria-describedby');
  const tip = id ? document.getElementById(id) : null;
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
  await user.keyboard('{Enter}');
  expect(play).toHaveBeenCalledWith('bright-chime', 50);
  const question = screen.getByRole('combobox', { name: 'New question sound' });
  await user.selectOptions(question, 'off');
  expect(invoke).toHaveBeenCalledWith('settings.update', { agentQuestionSound: 'off' });
  expect(
    screen.getByRole('button', { name: 'Preview question' }).getAttribute('aria-disabled'),
  ).toBe('true');
  await waitFor(() => expect(question).toHaveProperty('disabled', false));
  const volume = screen.getByRole('slider', { name: 'Agent sound volume' });
  fireEvent.change(volume, { target: { value: '25' } });
  fireEvent.pointerUp(volume);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('settings.update', { soundVolume: 25 }));
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
  client.clear();
});
