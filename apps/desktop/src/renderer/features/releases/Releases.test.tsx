// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ReleaseCard } from './ReleaseCard';
import { ReleaseSheet } from './ReleaseSheet';
import { readReleaseHistory, useReleases } from './release-store';
import { installedReleases } from './notes';
import { useUi } from '../../lib/ui-store';

const clients: QueryClient[] = [];
let plans: { status: string }[] = [];
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  localStorage.clear();
  plans = [];
  useReleases.setState({ open: false, selectedVersion: null, readVersions: [] });
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
});
function setup(version = '0.2.0') {
  const info = {
    version,
    platform: 'darwin',
    dbPath: '/profile/daybreak.sqlite',
    workerReady: true,
  };
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: {
      invoke: vi.fn(async (channel: string) => ({
        ok: true,
        data: channel === 'plans.list' ? plans : info,
      })),
    },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  clients.push(client);
  client.setQueryData(['app.info'], info);
  return {
    client,
    info,
    ...render(
      <QueryClientProvider client={client}>
        <ReleaseCard />
        <ReleaseSheet />
      </QueryClientProvider>,
    ),
  };
}
it('opens by keyboard, shows this version, has a dismissible focus tooltip and passes axe', async () => {
  const user = userEvent.setup();
  const { container } = setup();
  const card = screen.getByRole('button', { name: /What’s new in Daybreak/ });
  await user.tab();
  expect(document.activeElement).toBe(card);
  const tip = document.getElementById(card.getAttribute('aria-describedby') ?? '');
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
  await user.keyboard('{Enter}');
  const dialog = screen.getByRole('dialog', { name: 'What’s new' });
  expect(within(dialog).getByRole('heading', { name: 'A clearer view of your apps' })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Explore Search & ASO' }));
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
  // Browsers turn Escape into the dialog cancel event; jsdom doesn't.
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: /What’s new in Daybreak/ })).toBeTruthy();
  expect(readReleaseHistory()).toEqual([]);
});
it('keeps read state per version, persists acknowledgment and allows reopening old releases', async () => {
  const user = userEvent.setup();
  const { client, info } = setup('0.1.0');
  await user.click(screen.getByRole('button', { name: /What’s new in Daybreak/ }));
  expect(screen.queryByText('A clearer view of your apps')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Got it' }));
  expect(screen.queryByRole('button', { name: /What’s new in Daybreak/ })).toBeNull();
  expect(readReleaseHistory()).toEqual(['0.1.0']);
  act(() => client.setQueryData(['app.info'], { ...info, version: '0.2.0' }));
  await user.click(await screen.findByRole('button', { name: /What’s new in Daybreak/ }));
  await user.click(screen.getByText('Previous releases'));
  await user.click(screen.getByRole('button', { name: /Version 0.1.0.*Meet Daybreak/ }));
  expect(screen.getByRole('heading', { name: 'Meet Daybreak' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Got it' }));
  expect(screen.getByRole('button', { name: /What’s new in Daybreak/ })).toBeTruthy();
  act(() => useReleases.getState().show());
  await user.click(screen.getByRole('button', { name: 'Got it' }));
  expect(readReleaseHistory()).toEqual(['0.1.0', '0.2.0']);
  act(() => useReleases.getState().show('0.1.0'));
  expect(screen.getByRole('heading', { name: 'Meet Daybreak' })).toBeTruthy();
});
it('navigates through the normal app routes and acknowledges the notes', async () => {
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole('button', { name: /What’s new in Daybreak/ }));
  await user.keyboard('{Enter}');
  expect(useUi.getState().view).toBe('aso');
  expect(useReleases.getState().open).toBe(false);
  expect(readReleaseHistory()).toEqual(['0.2.0']);
});
it('does not show future notes or an unread card for an unknown version', () => {
  expect(installedReleases('0.1.0').map((note) => note.version)).toEqual(['0.1.0']);
  setup('0.0.9');
  expect(screen.queryByRole('button', { name: /What’s new in Daybreak/ })).toBeNull();
  act(() => useReleases.getState().show());
  expect(screen.getByText(/Release notes for this build haven’t been added/)).toBeTruthy();
});
it('recovers from invalid read history and blocked browser storage', () => {
  localStorage.setItem('daybreak.releases.read', '{broken');
  expect(readReleaseHistory()).toEqual([]);
  localStorage.setItem('daybreak.releases.read', '["garbage"]');
  expect(readReleaseHistory()).toEqual([]);
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Storage unavailable');
  });
  useReleases.getState().markRead('0.2.0');
  expect(useReleases.getState().readVersions).toEqual(['0.2.0']);
  useReleases.getState().markRead('invalid');
  expect(useReleases.getState().readVersions).toEqual(['0.2.0']);
  blocked.mockRestore();
});

it('can be dismissed without reading, and steps aside while plans need you', async () => {
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole('button', { name: 'Dismiss what’s new' }));
  expect(screen.queryByRole('button', { name: /What’s new in Daybreak/ })).toBeNull();
  expect(readReleaseHistory()).toEqual(['0.2.0']);

  cleanup();
  localStorage.clear();
  useReleases.setState({ readVersions: [] });
  plans = [{ status: 'draft' }];
  setup();
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: /What’s new in Daybreak/ })).toBeNull(),
  );
});
