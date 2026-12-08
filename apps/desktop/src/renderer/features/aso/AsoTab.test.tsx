// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import type { App, AsoFunnel, AsoInsights, AsoKeywords } from '@daybreak/contracts';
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
      top: [
        {
          id: '9',
          name: 'Mealime',
          rating: 4.8,
          ratings: 50000,
          iconUrl: 'https://is1-ssl.mzstatic.com/image/thumb/mealime/100x100bb.jpg',
        },
      ],
    },
  ],
  competitors: [
    {
      id: '9',
      name: 'Mealime',
      rating: 4.8,
      ratings: 50000,
      iconUrl: 'https://is1-ssl.mzstatic.com/image/thumb/mealime/100x100bb.jpg',
      appearances: 1,
    },
  ],
  checking: false,
  lastError: null,
};

const insights: AsoInsights = {
  audit: {
    version: 'next',
    findings: [
      {
        id: 'keywords-spaces',
        severity: 'fix',
        field: 'keywords',
        title: 'Spaces after commas',
        detail: 'Apple splits on commas.',
      },
    ],
    usage: { name: 22, subtitle: 18, keywords: 40 },
    terms: [
      { term: 'recipes', waste: null },
      { term: 'eatwise', waste: 'in_name' },
      { term: 'diet', waste: null },
    ],
    cleanedKeywords: 'recipes,diet',
    canApply: true,
  },
  ideas: [
    {
      term: 'macros',
      source: 'reviews',
      why: '4 of your reviews use this word.',
      rank: null,
      tracked: false,
    },
  ],
  experiments: [
    {
      id: 'e1',
      name: 'Bold screenshots',
      state: 'APPROVED',
      trafficProportion: 50,
      startDate: Date.UTC(2026, 10, 20),
      endDate: null,
      treatments: ['Bold'],
    },
  ],
  notes: [],
};

/** Replies for the channels added with ADR 0027 (nothing applied, Apple Ads not connected). */
const fresh = (channel: string) =>
  channel === 'aso.popularity'
    ? { connected: false, country: 'us', week: null, terms: [], error: null }
    : channel === 'aso.impact'
      ? { setup: 'waiting', changes: [] }
      : channel === 'aso.markets'
        ? {
            days: 30,
            locales: ['en-US'],
            markets: [],
            gaps: [],
            localizedConversion: null,
            notes: [],
          }
        : null;

function setup(f: AsoFunnel) {
  const invoke = vi.fn(async (channel: string) => ({
    ok: true,
    data:
      channel === 'aso.funnel'
        ? f
        : channel === 'aso.keywords' || channel === 'aso.setKeywords'
          ? keywords
          : channel === 'aso.enable' || channel === 'listing.propose'
            ? { id: 'plan-a' }
            : channel === 'aso.insights'
              ? insights
              : (fresh(channel) ?? []),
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
  // Removing a term lives in the row's details, not on every row.
  expect(screen.queryByRole('button', { name: 'Stop tracking “meal planner”' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Show who ranks for “meal planner”' }));
  await user.click(screen.getByRole('button', { name: 'Stop tracking “meal planner”' }));
  expect(invoke).toHaveBeenLastCalledWith('aso.setKeywords', {
    appId: APP,
    country: 'us',
    keywords: [],
  });
});

it('checks the listing, proposes the cleanup as a plan, and suggests terms to track', async () => {
  const { invoke } = setup(funnel('waiting'));
  expect(await screen.findByText('Spaces after commas.')).toBeTruthy();
  // Wasted keywords are struck through in the field itself.
  expect(screen.getByText('eatwise').closest('del')).toBeTruthy();
  expect(screen.getByText('Bold screenshots')).toBeTruthy();
  expect(screen.getByText('Running')).toBeTruthy();
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Clean up keywords' }));
  expect(invoke).toHaveBeenCalledWith('listing.propose', {
    appId: APP,
    version: 'next',
    changes: { keywords: 'recipes,diet' },
    goal: 'Stop wasting keyword characters',
  });
  await vi.waitFor(() => expect(useUi.getState().selectedPlanId).toBe('plan-a'));
  await user.click(screen.getByRole('button', { name: 'Track “macros”' }));
  expect(invoke).toHaveBeenCalledWith('aso.setKeywords', {
    appId: APP,
    country: 'us',
    keywords: ['meal planner', 'macros'],
  });
});

it('offers starter terms to a new user and tracks the ticked ones', async () => {
  const empty: AsoKeywords = { ...keywords, keywords: [], competitors: [] };
  const starter: AsoInsights = {
    ...insights,
    ideas: [
      { term: 'eatwise', source: 'starter', why: 'Your app’s name.', rank: null, tracked: false },
      {
        term: 'live healthier',
        source: 'starter',
        why: 'The words after your brand in the name.',
        rank: null,
        tracked: false,
      },
    ],
  };
  const invoke = vi.fn(async (channel: string) => ({
    ok: true,
    data:
      channel === 'aso.funnel'
        ? funnel('waiting')
        : channel === 'aso.keywords' || channel === 'aso.setKeywords'
          ? empty
          : channel === 'aso.insights'
            ? starter
            : (fresh(channel) ?? []),
  }));
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <AsoTab app={app} />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole('checkbox', { name: /live healthier/ }));
  await user.click(screen.getByRole('button', { name: 'Track 1 term' }));
  expect(invoke).toHaveBeenCalledWith('aso.setKeywords', {
    appId: APP,
    country: 'us',
    keywords: ['eatwise'],
  });
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('shows Apple Ads popularity next to each term, or offers the optional setup', async () => {
  const mount = (popularity: unknown) => {
    const invoke = vi.fn(async (channel: string) => ({
      ok: true,
      data:
        channel === 'aso.funnel'
          ? funnel('waiting')
          : channel === 'aso.keywords'
            ? keywords
            : channel === 'aso.insights'
              ? insights
              : channel === 'aso.popularity'
                ? popularity
                : channel === 'aso.impact'
                  ? { setup: 'waiting', changes: [] }
                  : [],
    }));
    Object.defineProperty(window, 'daybreak', {
      configurable: true,
      value: { invoke, onEvent: () => () => undefined },
    });
    return render(
      <QueryClientProvider client={new QueryClient()}>
        <AsoTab app={app} />
      </QueryClientProvider>,
    );
  };
  mount({
    connected: true,
    country: 'us',
    week: '2026-11-29',
    terms: [
      { term: 'meal planner', popularity: 4, score: 70, rankInGenre: 9, genre: 'FOOD_DRINK' },
    ],
    error: null,
  });
  expect(
    await screen.findByRole('img', { name: 'Search popularity 4 of 5, #9 in Food & Drink' }),
  ).toBeTruthy();
  expect(screen.getByText(/Bars show Apple’s search popularity/)).toBeTruthy();
  cleanup();

  mount({ connected: false, country: 'us', week: null, terms: [], error: null });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Connect Apple Ads' }));
  expect(useUi.getState().view).toBe('settings');
  expect(useUi.getState().settingsSection).toBe('keys');
});

it('starts with what to do, and each step moves focus to its section by keyboard', async () => {
  const { container } = setup(funnel('ready'));
  expect(
    await screen.findByText(
      'Your listing has one thing costing you search traffic: spaces after commas.',
    ),
  ).toBeTruthy();
  const user = userEvent.setup();
  screen.getByRole('button', { name: 'Fix the listing' }).focus();
  await user.keyboard('{Enter}');
  expect(document.activeElement?.id).toBe('aso-audit');
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('sorts the keyword table and filters it by keyboard, with advice for each term', async () => {
  const { container } = setup(funnel('ready'));
  const table = await screen.findByRole('table', { name: 'Tracked search terms' });
  expect(table.textContent).toContain('Keep');
  const user = userEvent.setup();
  const rankSort = screen.getByRole('button', { name: /^Your rank/ });
  expect(rankSort.closest('th')?.getAttribute('aria-sort')).toBe('ascending');
  rankSort.focus();
  await user.keyboard('{Enter}');
  expect(rankSort.closest('th')?.getAttribute('aria-sort')).toBe('descending');
  const close = screen.getByRole('button', { name: /^11–30/ });
  close.focus();
  await user.keyboard('{Enter}');
  expect(close.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('No terms in “11–30”.')).toBeTruthy();
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('names the page’s four parts in a bar that jumps to each by keyboard', async () => {
  const { container } = setup(funnel('ready'));
  await screen.findByRole('heading', { name: 'Check your listing' });
  const bar = screen.getByRole('navigation', { name: 'Parts of this page' });
  const parts = Array.from(bar.querySelectorAll('button')).map((b) => b.textContent);
  expect(parts).toEqual(['01Traffic', '02Search ranks', '03Your listing', '04Changes']);
  const user = userEvent.setup();
  screen.getByRole('button', { name: /Search ranks/ }).focus();
  await user.tab();
  expect(document.activeElement?.textContent).toBe('03Your listing');
  const tip = document.getElementById(
    document.activeElement?.getAttribute('aria-describedby') ?? '',
  );
  expect(tip?.textContent).toContain('What should you change?');
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Enter}');
  expect(document.activeElement?.id).toBe('aso-audit');
  expect(screen.getByRole('button', { name: /Your listing/ }).getAttribute('aria-current')).toBe(
    'true',
  );
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('explains App Store search to a newcomer behind one keyboard toggle', async () => {
  const { container } = setup(funnel('ready'));
  const toggle = await screen.findByRole('button', { name: /New to App Store search/ });
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  const primer = screen.getByText(/Search reads only three fields/).closest('ul');
  expect(primer?.hidden).toBe(true);
  const user = userEvent.setup();
  toggle.focus();
  await user.keyboard('{Enter}');
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(primer?.hidden).toBe(false);
  expect(screen.getByRole('heading', { level: 3, name: 'Are people finding you?' })).toBeTruthy();
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
