// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import type { ActivityData } from '@daybreak/contracts';
import { useUi } from '../lib/ui-store';
import { SyncStatus } from './SyncStatus';

type Connection = ActivityData['connections'][number];
const conn = (over: Partial<Connection>): Connection => ({
  id: 'reviews:a1',
  source: 'reviews',
  scopeId: 'a1',
  label: 'EatWise reviews',
  detail: 'App Store',
  appId: 'a1',
  status: 'ok',
  attemptedAt: 1,
  lastSuccessAt: 1,
  errorCode: null,
  canCheck: true,
  ...over,
});
let connections: Connection[] = [];
const check = vi.fn();
vi.mock('../lib/activity', () => ({
  useActivity: () => ({
    data: {
      worker: 'ready',
      checkedAt: 1,
      data: { at: 1, jobs: [], counts: { queued: 0, running: 0, failed: 0 }, connections },
    },
  }),
  useActivityAction: () => ({ isPending: false, mutate: check }),
}));
vi.mock('../lib/ipc', () => ({
  useApps: () => ({ data: [{ id: 'a1', name: 'EatWise', ascAppId: null }] }),
  useListing: () => ({ data: undefined }),
  useSyncNow: () => ({ isPending: false, mutate: vi.fn() }),
  useSyncState: () => ({ data: [{ appId: 'a1', syncing: false, lastSyncAt: 1, errors: [] }] }),
}));
vi.mock('../features/app/AppPage', () => ({ AppIcon: () => <span aria-hidden="true" /> }));

afterEach(() => {
  cleanup();
  check.mockReset();
  useUi.setState({ view: 'brief' });
});

it('stays calm when everything syncs', () => {
  connections = [conn({})];
  render(<SyncStatus tinted={false} />);
  expect(screen.getByRole('button', { name: /^Synced / })).toBeTruthy();
});

it('opens by keyboard, fixes a rejected key in Store keys, and closes on Escape', async () => {
  connections = [
    conn({ status: 'error', errorCode: 'AUTH_EXPIRED' }),
    conn({ id: 'crashes:a1', source: 'crashes', status: 'setup', detail: 'No Sentry project' }),
  ];
  const { container } = render(<SyncStatus tinted={false} />);
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', {
    name: '2 issues: EatWise reviews stopped syncing',
  });
  expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
  await user.tab();
  expect(document.activeElement).toBe(trigger);
  // Keyboard focus shows the tooltip right away (AGENTS.md §5.3).
  fireEvent.focus(trigger);
  expect(
    screen
      .getAllByRole('tooltip', { hidden: true })
      .some((t) => t.textContent === 'Sync status for every app' && t.hasAttribute('data-open')),
  ).toBe(true);
  await user.keyboard('{Enter}');
  const panel = screen.getByRole('dialog', { name: 'Sync status' });
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  expect(document.activeElement).toBe(panel);
  const needs = within(panel).getByRole('region', { name: 'Needs you' });
  expect(within(needs).getByText(/rejected Daybreak’s key/)).toBeTruthy();
  expect(
    (await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);

  // A rejected key isn't fixed by retrying: it goes to Store keys.
  await user.click(within(needs).getByRole('button', { name: 'Fix in Store keys' }));
  expect(useUi.getState().view).toBe('settings');
  expect(check).not.toHaveBeenCalled();
  expect(container.ownerDocument.querySelector('[role="dialog"]')).toBeNull();

  await user.click(trigger);
  expect(screen.getByRole('dialog', { name: 'Sync status' })).toBeTruthy();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Sync status' })).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it('retries temporary failures and links to background tasks', async () => {
  connections = [conn({ status: 'error', errorCode: 'UNAVAILABLE' })];
  render(<SyncStatus tinted={false} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'EatWise reviews stopped syncing' }));
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(check).toHaveBeenCalledWith({ source: 'reviews', scopeId: 'a1' });
  await user.click(screen.getByRole('button', { name: 'Background tasks' }));
  expect(useUi.getState().view).toBe('activity');
});
