// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { DailyBriefSchema } from '@daybreak/contracts';
import { MenuBarBrief, navigateFor } from './MenuBarBrief';

afterEach(cleanup);

const brief = DailyBriefSchema.parse({
  generatedAt: Date.now(),
  since: Date.now() - 86_400_000,
  headline: 'Apple rejected MyLinks 1.0.1',
  summary: [{ text: 'Nothing else is waiting.' }],
  top: [
    {
      id: 'rejected:v1',
      kind: 'rejection',
      title: 'Apple rejected MyLinks 1.0.1',
      why: 'App Review sent notes in App Store Connect.',
      action: 'See builds',
      appId: 'a1',
      target: { type: 'app', appId: 'a1', tab: 'builds' },
      score: 200,
    },
  ],
  more: 0,
  apps: [],
  wins: [],
  muted: { apps: 0, shortReviews: 0 },
});

function setup() {
  const invoke = vi.fn(async (channel: string) =>
    channel === 'brief.daily'
      ? { ok: true, data: brief }
      : channel === 'recap.latest'
        ? { ok: true, data: null }
        : channel === 'apps.list' || channel === 'brief.rules'
          ? { ok: true, data: [] }
          : { ok: true, data: { ok: true } },
  );
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  const r = render(
    <QueryClientProvider client={new QueryClient()}>
      <MenuBarBrief />
    </QueryClientProvider>,
  );
  return { ...r, invoke };
}

it('shows what needs you and opens it in the main window, by keyboard', async () => {
  const { container, invoke } = setup();
  expect(await screen.findByRole('heading', { name: 'Apple rejected MyLinks 1.0.1' })).toBeTruthy();
  const row = screen.getByRole('button', { name: /Apple rejected MyLinks 1\.0\.1.*App Review/ });
  const user = userEvent.setup();
  for (let i = 0; i < 15 && document.activeElement !== row; i++) await user.tab();
  expect(document.activeElement).toBe(row);
  await user.keyboard('{Enter}');
  expect(invoke).toHaveBeenCalledWith('menubar.openMain', {
    navigate: { type: 'ui.navigate', view: 'app', appId: 'a1', tab: 'builds' },
  });
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('closes on Escape, and opens the whole brief from the footer', async () => {
  const { invoke } = setup();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Open Daybreak' }));
  expect(invoke).toHaveBeenCalledWith('menubar.openMain', {
    navigate: { type: 'ui.navigate', view: 'brief' },
  });
  await user.keyboard('{Escape}');
  expect(invoke).toHaveBeenCalledWith('menubar.hide', {});
});

it('maps every brief target to a screen', () => {
  expect(navigateFor({ type: 'reviews', appId: null })).toEqual({
    type: 'ui.navigate',
    view: 'reviews',
  });
  expect(navigateFor({ type: 'plan', planId: 'p' })).toEqual({
    type: 'ui.navigate',
    view: 'plans',
    planId: 'p',
  });
  expect(navigateFor({ type: 'settings', section: 'keys' })).toEqual({
    type: 'ui.navigate',
    view: 'settings',
  });
});
