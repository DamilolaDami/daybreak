// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import type { App, AsoFunnel, AsoKeywords } from '@daybreak/contracts';
import { useUi } from '../../lib/ui-store';
import { AsoTab } from './AsoTab';

const APP = '00000000-0000-4000-8000-0000000000a1';
const app = { id: APP, name: 'EatWise', ascAppId: '123', ascCredentialId: 'c' } as App;
afterEach(() => {
  cleanup();
  useUi.setState({ planDialogOpen: false, selectedPlanId: null });
});

const zero = { impressions: 0, pageViews: 0, gets: 0 };
const funnel = (setup: AsoFunnel['setup']): AsoFunnel => ({
  setup,
  days: [],
  totals: zero,
  previous: zero,
  sources: [],
  daysAvailable: 0,
  lastSyncedAt: null,
  lastError: null,
});
const keywords: AsoKeywords = {
  country: 'us',
  keywords: [
    {
      keyword: 'meal planner',
      rank: 5,
      change: 7,
      checkedOn: '2026-11-28',
      history: [],
      top: [{ id: '9', name: 'Mealime', rating: 4.8, ratings: 50000 }],
    },
  ],
  competitors: [{ id: '9', name: 'Mealime', rating: 4.8, ratings: 50000, appearances: 1 }],
  checking: false,
  lastError: null,
};

function setup(f: AsoFunnel) {
  const invoke = vi.fn(async (channel: string) => ({
    ok: true,
    data:
      channel === 'aso.funnel'
        ? f
        : channel === 'aso.keywords' || channel === 'aso.setKeywords'
          ? keywords
          : channel === 'aso.enable'
            ? { id: 'plan-a' }
            : [],
  }));
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  const r = render(
    <QueryClientProvider client={new QueryClient()}>
      <AsoTab app={app} />
    </QueryClientProvider>,
  );
  return { ...r, invoke };
}

it('turns analytics on through a plan', async () => {
  const { invoke, container } = setup(funnel('off'));
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Turn on analytics' }));
  expect(invoke).toHaveBeenCalledWith('aso.enable', { appId: APP });
  await vi.waitFor(() => expect(useUi.getState().selectedPlanId).toBe('plan-a'));
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('shows ranks and tracks new terms by keyboard', async () => {
  const { invoke } = setup(funnel('waiting'));
  expect(await screen.findByText('#5')).toBeTruthy();
  expect(screen.getByText('Apple is preparing your first reports')).toBeTruthy();
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Track a search term'), 'Calorie Counter, recipes{Enter}');
  expect(invoke).toHaveBeenCalledWith('aso.setKeywords', {
    appId: APP,
    country: 'us',
    keywords: ['meal planner', 'calorie counter', 'recipes'],
  });
  await user.click(screen.getByRole('button', { name: 'Stop tracking “meal planner”' }));
  expect(invoke).toHaveBeenLastCalledWith('aso.setKeywords', {
    appId: APP,
    country: 'us',
    keywords: [],
  });
});
