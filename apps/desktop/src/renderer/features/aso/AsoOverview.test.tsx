// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import type { AsoOverview as Overview } from '@daybreak/contracts';
import { useUi } from '../../lib/ui-store';
import { AsoOverview } from './AsoOverview';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
afterEach(() => {
  cleanup();
  useUi.setState({ planDialogOpen: false, view: 'aso' });
});
const c = (impressions: number, pageViews: number, gets: number) => ({
  impressions,
  pageViews,
  gets,
});
const overview: Overview = {
  apps: [
    {
      appId: A,
      name: 'EatWise',
      setup: 'ready',
      totals: c(1000, 100, 10),
      previous: c(900, 100, 20),
      daysAvailable: 30,
      trackedKeywords: 3,
    },
    {
      appId: B,
      name: 'MyLinks',
      setup: 'off',
      totals: c(0, 0, 0),
      previous: c(0, 0, 0),
      daysAvailable: 0,
      trackedKeywords: 0,
    },
  ],
  movers: [{ appId: A, appName: 'EatWise', keyword: 'meal planner', rank: 12, change: -8 }],
  sharedCompetitors: [],
};

function setup() {
  const invoke = vi.fn(async (channel: string) => ({
    ok: true,
    data:
      channel === 'aso.overview'
        ? overview
        : channel === 'apps.list'
          ? [
              { id: A, name: 'EatWise' },
              { id: B, name: 'MyLinks' },
            ]
          : channel === 'aso.enable'
            ? { id: 'p' }
            : [],
  }));
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  const r = render(
    <QueryClientProvider client={new QueryClient()}>
      <AsoOverview />
    </QueryClientProvider>,
  );
  return { ...r, invoke };
}

it('shows every app’s funnel, what fell, and turns analytics on where it’s off', async () => {
  const { container, invoke } = setup();
  expect(await screen.findByText('−50%')).toBeTruthy();
  expect(screen.getByText('Analytics is off')).toBeTruthy();
  expect(screen.getByText('meal planner')).toBeTruthy();
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Turn on for it' }));
  expect(invoke).toHaveBeenCalledWith('aso.enable', { appId: B });
  await vi.waitFor(() => expect(useUi.getState().planDialogOpen).toBe(true));
  await user.click(screen.getByRole('button', { name: /^EatWise/ }));
  expect(useUi.getState()).toMatchObject({ view: 'app', selectedAppId: A, appTab: 'aso' });
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
