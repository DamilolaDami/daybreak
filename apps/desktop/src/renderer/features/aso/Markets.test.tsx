// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import type { App, AsoMarkets, Market } from '@daybreak/contracts';
import { Markets, marketsAnswer } from './Markets';

const askAgent = vi.hoisted(() => vi.fn());
vi.mock('../../lib/agent-store', () => ({ askAgent }));

const APP = '00000000-0000-4000-8000-0000000000a1';
const app = { id: APP, name: 'Fernly', ascAppId: '1', ascCredentialId: 'c' } as App;
afterEach(() => {
  cleanup();
  askAgent.mockClear();
});

const market = (
  territory: string,
  name: string,
  language: string,
  share: number,
  localized: boolean,
): Market => ({
  territory,
  code: territory,
  name,
  language,
  locale: territory === 'DE' ? 'de-DE' : 'en-US',
  impressions: Math.round(share * 10_000),
  pageViews: Math.round(share * 1_000),
  gets: Math.round(share * 200),
  share,
  conversion: 0.2,
  localized,
});
const data: AsoMarkets = {
  days: 30,
  locales: ['en-US'],
  markets: [
    market('US', 'United States', 'English', 0.7, true),
    market('DE', 'Germany', 'German', 0.12, false),
  ],
  gaps: ['DE'],
  localizedConversion: 0.4,
  notes: [],
};

function setup(m: AsoMarkets) {
  const invoke = vi.fn(async () => ({ ok: true, data: m }));
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <Markets app={app} />
    </QueryClientProvider>,
  );
}

it('says which countries see a page not in their language', () => {
  expect(marketsAnswer('Fernly', data)).toBe(
    'Germany brings 12% of the people who see Fernly, but your page there is only in English.',
  );
  expect(marketsAnswer('Fernly', { ...data, gaps: [] })).toMatch(/every country/);
});

it('lists countries and drafts a translation from the keyboard', async () => {
  const { container } = setup(data);
  const table = await screen.findByRole('table', { name: /countries by share/i });
  expect(
    within(table)
      .getAllByRole('rowheader')
      .map((r) => r.textContent),
  ).toEqual(['United States', 'Germany']);
  const user = userEvent.setup();
  const button = screen.getByRole('button', { name: 'Translate into German' });
  while (document.activeElement !== button) await user.tab();
  const tip = document.getElementById(button.getAttribute('aria-describedby') ?? '');
  expect(tip?.textContent).toMatch(/plan/);
  await user.keyboard('{Enter}');
  expect(askAgent).toHaveBeenCalledWith(
    expect.stringContaining('into German (de-DE) for Germany'),
    expect.objectContaining({ appId: APP, tab: 'aso' }),
  );
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('shows no translate action when nothing is missing', async () => {
  setup({ ...data, gaps: [] });
  await screen.findByRole('table');
  expect(screen.queryByRole('button', { name: /translate/i })).toBeNull();
});
