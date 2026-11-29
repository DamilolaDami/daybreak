// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { WeeklyRecapSchema, type WeeklyRecap } from '@daybreak/contracts';
import { useUi } from '../../lib/ui-store';
import { RecapDialog } from './RecapDialog';

beforeAll(() => {
  // jsdom has no modal dialogs; enough of one for open/close.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  useUi.setState({ recapOpen: false });
});

const recap: WeeklyRecap = WeeklyRecapSchema.parse({
  generatedAt: Date.UTC(2026, 10, 27, 16),
  since: Date.UTC(2026, 10, 20, 16),
  headline: 'A good week: downloads are up',
  highlights: ['140 first-time downloads, 33% more than last week.'],
  totals: {
    downloads: 140,
    previousDownloads: 105,
    reviews: 3,
    rating: 4,
    replies: 2,
    plansApplied: 1,
  },
  apps: [],
});

function setup(latest: WeeklyRecap | null) {
  const invoke = vi.fn(async (channel: string) =>
    channel === 'recap.refresh' ? { ok: true, data: recap } : { ok: true, data: latest },
  );
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  useUi.setState({ recapOpen: true });
  const r = render(
    <QueryClientProvider client={new QueryClient()}>
      <RecapDialog />
    </QueryClientProvider>,
  );
  return { ...r, invoke };
}

it('shows the week’s numbers and closes from its button', async () => {
  const { container } = setup(recap);
  expect(
    await screen.findByRole('heading', { name: 'A good week: downloads are up' }),
  ).toBeTruthy();
  expect(screen.getByText('+33% vs last week')).toBeTruthy();
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Close recap' }));
  expect(useUi.getState().recapOpen).toBe(false);
});

it('writes the first recap on demand', async () => {
  const { invoke } = setup(null);
  const write = await screen.findByRole('button', { name: /Write it now/ });
  const user = userEvent.setup();
  await user.click(write);
  expect(invoke).toHaveBeenCalledWith('recap.refresh', {});
  expect(await screen.findByText('140')).toBeTruthy();
});
