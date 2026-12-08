// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import type { App, AsoImpact, ChangeImpact as Impact } from '@daybreak/contracts';
import { ChangeImpact } from './ChangeImpact';

const APP = '00000000-0000-4000-8000-0000000000a1';
const app = { id: APP, name: 'EatWise', ascAppId: '123', ascCredentialId: 'c' } as App;
afterEach(cleanup);

const change = (n: number, over: Partial<Impact> = {}): Impact => ({
  planId: `p${n}`,
  kind: 'listing',
  title: `Change ${n}`,
  at: Date.UTC(2026, 10, 20 - n),
  date: `2026-11-${String(20 - n).padStart(2, '0')}`,
  verdict: 'better',
  daysBefore: 14,
  daysAfter: 9,
  metrics: [
    { key: 'impressions', before: 1000, after: 1200, change: 0.2 },
    { key: 'pageViewRate', before: 0.1, after: 0.11, change: 0.1 },
    { key: 'conversion', before: 0.25, after: 0.25, change: 0 },
    { key: 'gets', before: 25, after: 33, change: 0.32 },
  ],
  ranks: {
    improved: 2,
    worse: 0,
    same: 1,
    movers: [{ keyword: 'meal planner', before: 30, after: 12 }],
  },
  overlaps: false,
  note: null,
  ...over,
});

function setup(data: AsoImpact) {
  const invoke = vi.fn(async () => ({ ok: true, data }));
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ChangeImpact app={app} />
    </QueryClientProvider>,
  );
}

it('reads each change as one line, with the full before/after behind Details by keyboard', async () => {
  const { container } = setup({
    setup: 'ready',
    changes: [
      change(1),
      change(2, { verdict: 'too_early', daysAfter: 3, overlaps: true, ranks: null }),
    ],
  });
  expect(await screen.findByText('Downloads up 32%')).toBeTruthy();
  expect(screen.getByText('Too early to tell')).toBeTruthy();
  expect(screen.getByText('3 of 7 days of reports')).toBeTruthy();
  // Detail stays out of the way until asked for.
  expect(screen.queryByText(/2 up, 0 down/)).toBeNull();
  expect(screen.queryByText(/their effects overlap/)).toBeNull();

  const user = userEvent.setup();
  const details = screen.getByRole('button', { name: 'Show details for “Change 1”' });
  expect(details.getAttribute('aria-expanded')).toBe('false');
  details.focus();
  await user.keyboard('{Enter}');
  expect(details.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByRole('table', { name: 'Before and since “Change 1”' })).toBeTruthy();
  expect(screen.getByText(/2 up, 0 down/)).toBeTruthy();
  expect(screen.getByText(/“meal planner” #30 → #12/)).toBeTruthy();

  screen.getByRole('button', { name: 'Show details for “Change 2”' }).focus();
  await user.keyboard('{Enter}');
  expect(screen.getByText(/their effects overlap/)).toBeTruthy();
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('shows three changes, then the rest on request by keyboard', async () => {
  setup({ setup: 'ready', changes: [1, 2, 3, 4, 5].map((n) => change(n)) });
  expect(await screen.findByText('Change 3')).toBeTruthy();
  expect(screen.queryByText('Change 4')).toBeNull();
  const more = screen.getByRole('button', { name: 'Show 2 older' });
  expect(more.getAttribute('aria-expanded')).toBe('false');
  const user = userEvent.setup();
  more.focus();
  await user.keyboard('{Enter}');
  expect(screen.getByText('Change 5')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Show fewer' })).toBeTruthy();
});

it('explains what to do when there is nothing to compare', async () => {
  setup({ setup: 'off', changes: [change(1, { verdict: 'no_data', ranks: null })] });
  expect(
    await screen.findByText('Turn on App Store analytics above to see what changed'),
  ).toBeTruthy();
  cleanup();
  setup({ setup: 'ready', changes: [] });
  expect(await screen.findByText(/Nothing applied in the last 90 days/)).toBeTruthy();
});
