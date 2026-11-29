// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { useUi } from '../../lib/ui-store';
import { Onboarding } from './Onboarding';

afterEach(() => {
  cleanup();
  useUi.setState({ onboardingOpen: false });
});

function setup() {
  const invoke = vi.fn(async (channel: string, input: unknown) => {
    switch (channel) {
      case 'agent.status':
        return {
          ok: true,
          data: {
            engines: [
              {
                engine: 'claude',
                installed: true,
                signedIn: true,
                billing: 'subscription',
                version: '2.0.0',
                path: '/usr/local/bin/claude',
                loginCommand: 'claude auth login',
              },
              {
                engine: 'codex',
                installed: false,
                signedIn: null,
                billing: null,
                version: null,
                path: null,
                loginCommand: 'codex login',
              },
            ],
          },
        };
      case 'apps.list':
      case 'credentials.list':
        return { ok: true, data: [] };
      case 'brief.rules':
        return { ok: true, data: { hour: 8, notify: true, minReviewWords: 0, mutedApps: [] } };
      case 'settings.update':
        return { ok: true, data: { ...(input as object) } };
      default:
        return { ok: true, data: {} };
    }
  });
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  useUi.setState({ onboardingOpen: true });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const r = render(
    <QueryClientProvider client={client}>
      <Onboarding />
    </QueryClientProvider>,
  );
  return { ...r, invoke };
}

it('walks every step by keyboard, focuses each heading and saves when finished', async () => {
  const { invoke, container } = setup();
  const user = userEvent.setup();
  expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Good morning');
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
  await user.click(screen.getByRole('button', { name: 'Get started' }));
  const agentHeading = await screen.findByRole('heading', { name: 'Pick your agent' });
  expect(document.activeElement).toBe(agentHeading);
  expect(await screen.findByRole('radio', { name: /Claude Code/ })).toBeTruthy();
  expect(screen.getByText(/Ready · uses your subscription/)).toBeTruthy();
  // Skip is reachable by keyboard and explains itself on focus.
  const skip = screen.getByRole('button', { name: 'Skip' });
  for (let i = 0; i < 12 && document.activeElement !== skip; i++) await user.tab();
  expect(document.activeElement).toBe(skip);
  const tip = document.getElementById(skip.getAttribute('aria-describedby') ?? '');
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
  await user.keyboard('{Enter}');
  // Adding the first app happens inline, not in a dialog.
  await screen.findByRole('heading', { name: 'Where is your app published?' });
  expect(screen.queryByRole('dialog')).toBeNull();
  const nav = screen.getByRole('navigation', { name: 'Setup steps' });
  expect(nav.textContent).toContain('Name your app');
  await user.click(screen.getByRole('button', { name: 'Skip' }));
  await screen.findByRole('heading', { name: 'Turn on sales reports' });
  expect(screen.getByText(/Add an app first/)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByRole('heading', { name: 'Crashes and subscriptions' });
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByRole('heading', { name: /When should your brief be ready/ });
  expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Open Daybreak' }));
  expect(invoke).toHaveBeenCalledWith('settings.update', { onboarded: true });
  await vi.waitFor(() => expect(useUi.getState().onboardingOpen).toBe(false));
  expect(useUi.getState().view).toBe('brief');
});

it('marks finished steps for screen readers and can go back', async () => {
  setup();
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Get started' }));
  await screen.findByRole('heading', { name: 'Pick your agent' });
  const nav = screen.getByRole('navigation', { name: 'Setup steps' });
  expect(nav.querySelector('[aria-current="step"]')?.textContent).toContain('Your agent');
  expect(nav.textContent).toContain('(done)');
  await user.click(screen.getByRole('button', { name: 'Back' }));
  await screen.findByRole('heading', { name: /Good morning/ });
});
