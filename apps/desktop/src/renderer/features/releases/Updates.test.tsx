// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { UpdateStatusSchema } from '@daybreak/contracts';
import { UpdateCard } from './UpdateCard';
import { UpdateSettings } from './UpdateSettings';
const available = UpdateStatusSchema.parse({
  state: 'available',
  currentVersion: '0.2.0',
  checkedAt: 1,
  release: {
    version: '0.3.0',
    platform: 'darwin',
    arch: 'arm64',
    publishedAt: 1,
    summary: 'Improvements',
    downloadUrl:
      'https://github.com/DamilolaDami/daybreak-releases/releases/download/v0.3.0/Daybreak-0.3.0-arm64.dmg',
    sha256: 'a'.repeat(64),
  },
});
const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((c) => c.clear());
});
function setup(status = available, settings = false) {
  const invoke = vi.fn(async (channel: string) => ({
    ok: true,
    data:
      channel === 'updates.install'
        ? { restarting: true }
        : channel === 'updates.download'
          ? { opened: true }
          : available,
  }));
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  clients.push(client);
  client.setQueryData(['updates.check'], status);
  return {
    invoke,
    ...render(
      <QueryClientProvider client={client}>
        {settings ? <UpdateSettings /> : <UpdateCard />}
      </QueryClientProvider>,
    ),
  };
}
it('shows a real available version and downloads through typed IPC by keyboard with a dismissible tooltip', async () => {
  const user = userEvent.setup();
  const { container, invoke } = setup();
  expect(screen.getByRole('region', { name: 'Daybreak update' })).toBeTruthy();
  expect(screen.getByText('Daybreak 0.3.0 is ready.')).toBeTruthy();
  await user.tab();
  const button = screen.getByRole('button', { name: 'Download update' });
  expect(document.activeElement).toBe(button);
  const tip = document.getElementById(button.getAttribute('aria-describedby') ?? '');
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
  await user.keyboard('{Enter}');
  expect(invoke).toHaveBeenCalledWith('updates.download', {});
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
it.each([
  { state: 'current', currentVersion: '0.2.0', checkedAt: 1 },
  { state: 'error', currentVersion: '0.2.0', checkedAt: 1, message: 'Offline' },
])('keeps the update card hidden when status is $state', (status) => {
  setup(UpdateStatusSchema.parse(status));
  expect(screen.queryByRole('region', { name: 'Daybreak update' })).toBeNull();
});
it('allows an explicit keyboard check from About and shows the result accessibly', async () => {
  const user = userEvent.setup();
  const { invoke, container } = setup(
    UpdateStatusSchema.parse({ state: 'current', currentVersion: '0.2.0', checkedAt: 1 }),
    true,
  );
  expect(screen.getByText('You’re using the latest version.')).toBeTruthy();
  await user.tab();
  await user.keyboard('{Enter}');
  expect(invoke).toHaveBeenCalledWith('updates.check', { force: true });
  await screen.findByText('Daybreak 0.3.0 is available.');
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('shows download progress without allowing duplicate downloads', async () => {
  setup(UpdateStatusSchema.parse({ ...available, state: 'downloading', percent: 48 }));
  expect(screen.getByRole('status').textContent).toContain('48%');
  expect(screen.getByRole('button', { name: 'Downloading update' }).getAttribute('aria-busy')).toBe(
    'true',
  );
});
it('offers an accessible explicit restart only after download is ready', async () => {
  const user = userEvent.setup();
  const { invoke, container } = setup(UpdateStatusSchema.parse({ ...available, state: 'ready' }));
  await user.tab();
  const button = screen.getByRole('button', { name: 'Restart to update' });
  expect(document.activeElement).toBe(button);
  const tip = document.getElementById(button.getAttribute('aria-describedby') ?? '');
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
  await user.keyboard('{Enter}');
  expect(invoke).toHaveBeenCalledWith('updates.install', {});
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
