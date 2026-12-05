// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { useUi } from '../../lib/ui-store';
import { search, type Command } from './commands';

const askAgent = vi.fn();
const activityMutate = vi.fn();
vi.mock('../../lib/activity', () => ({
  useActivity: () => ({
    data: {
      worker: 'ready',
      data: {
        jobs: [],
        connections: [
          {
            id: 'reviews:a1',
            source: 'reviews',
            scopeId: 'a1',
            label: 'EatWise reviews',
            canCheck: true,
          },
        ],
      },
    },
    refetch: vi.fn(),
  }),
  useActivityAction: () => ({ isPending: false, mutate: activityMutate }),
}));
vi.mock('../../lib/agent-store', () => ({
  askAgent: (...a: unknown[]) => askAgent(...a),
  useAgent: () => ({
    toggle: vi.fn(),
    reset: vi.fn(),
    cancel: vi.fn(),
    open: true,
    pending: false,
    messages: [],
  }),
}));
vi.mock('../../lib/ipc', () => ({
  useApps: () => ({
    data: [{ id: 'a1', name: 'EatWise', bundleId: 'com.eats', packageName: null }],
  }),
  usePlans: () => ({ data: [] }),
  useSyncNow: () => ({ mutate: vi.fn() }),
  useSyncSales: () => ({ mutate: vi.fn() }),
  useCheckUpdates: () => ({ mutate: vi.fn() }),
  useInstallUpdate: () => ({ mutate: vi.fn() }),
  useDownloadUpdate: () => ({ mutate: vi.fn() }),
  useUpdateStatus: () => ({ data: { state: 'current' } }),
  useReviewActions: () => ({ analyze: { mutate: vi.fn() } }),
  useReviews: () => ({ data: { pages: [] } }),
}));
const { CommandPalette } = await import('./CommandPalette');

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  useUi.setState({ paletteOpen: false, view: 'brief' });
});

it('ranks label prefix matches first and needs every word', () => {
  const c = (label: string, keywords = ''): Command => ({
    id: label,
    group: 'Actions',
    label,
    keywords,
    run: () => undefined,
  });
  const all = [c('Downloads chart', 'sales'), c('Fetch sales reports'), c('Today')];
  // A word in the label beats a keyword-only match.
  expect(search(all, 'sales').map((x) => x.label)).toEqual([
    'Fetch sales reports',
    'Downloads chart',
  ]);
  expect(search(all, 'downloads sales').map((x) => x.label)).toEqual(['Downloads chart']);
  expect(search(all, 'nothing')).toEqual([]);
});

it('opens focused, runs the highlighted result with the keyboard, and passes axe', async () => {
  const user = userEvent.setup();
  useUi.getState().openPalette();
  const { container } = render(<CommandPalette />);
  const box = screen.getByRole('combobox');
  expect(document.activeElement).toBe(box);
  await user.type(box, 'eatwise sales');
  expect(screen.getAllByRole('option')[0]?.textContent).toContain('EatWise: Sales');
  const { violations } = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(violations.map((v) => v.id)).toEqual([]);
  await user.keyboard('{Enter}');
  await new Promise((r) => setTimeout(r, 0));
  expect(useUi.getState()).toMatchObject({ paletteOpen: false, view: 'app', appTab: 'sales' });
});

it('sends anything typed to the agent as the last option', async () => {
  const user = userEvent.setup();
  useUi.getState().openPalette();
  render(<CommandPalette />);
  await user.type(screen.getByRole('combobox'), 'why did downloads drop');
  const options = screen.getAllByRole('option');
  expect(options.at(-1)?.textContent).toContain('Ask the agent');
  await user.keyboard('{End}');
  for (let i = 0; i < options.length; i++) await user.keyboard('{ArrowDown}');
  await user.keyboard('{Enter}');
  await new Promise((r) => setTimeout(r, 0));
  expect(askAgent).toHaveBeenCalledWith(
    'why did downloads drop',
    expect.objectContaining({ view: 'brief' }),
  );
});

it('opens release impact for a specific app from the command palette', async () => {
  const user = userEvent.setup();
  useUi.getState().openPalette();
  render(<CommandPalette />);
  await user.type(screen.getByRole('combobox'), 'eatwise release impact');
  expect(screen.getAllByRole('option')[0]?.textContent).toContain('EatWise: Release impact');
  await user.keyboard('{Enter}');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(useUi.getState()).toMatchObject({
    view: 'app',
    selectedAppId: 'a1',
    appTab: 'impact',
    paletteOpen: false,
  });
});

it('runs a read-only connection check from the keyboard', async () => {
  const user = userEvent.setup();
  useUi.getState().openPalette();
  render(<CommandPalette />);
  await user.type(screen.getByRole('combobox'), 'check eatwise reviews');
  await user.keyboard('{Enter}');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(activityMutate).toHaveBeenCalledWith({ source: 'reviews', scopeId: 'a1' });
  expect(useUi.getState().view).toBe('activity');
});
