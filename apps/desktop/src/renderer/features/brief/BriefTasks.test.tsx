// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { DailyBriefSchema, type DailyBrief } from '@daybreak/contracts';
import { useUi } from '../../lib/ui-store';
import { BriefTasks } from './BriefTasks';

afterEach(() => {
  cleanup();
  useUi.setState({ planDialogOpen: false, selectedPlanId: null });
});

const base = DailyBriefSchema.parse({
  generatedAt: 1,
  since: 0,
  headline: 'One thing',
  summary: [],
  top: [
    {
      id: 'unhappy:a1',
      kind: 'unhappy_reviews',
      title: 'Answer 2 unhappy reviews on EatWise',
      why: '“It crashes on login”',
      action: 'Reply',
      appId: 'a1',
      target: { type: 'reviews', appId: 'a1' },
      score: 82,
    },
  ],
  more: 0,
  apps: [],
  wins: [],
  muted: { apps: 0, shortReviews: 0 },
});

function setup(brief: DailyBrief) {
  const invoke = vi.fn(async (channel: string) =>
    channel === 'apps.list' ? { ok: true, data: [] } : { ok: true, data: { queued: true } },
  );
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  const onOpen = vi.fn();
  const r = render(
    <QueryClientProvider client={new QueryClient()}>
      <BriefTasks brief={brief} onOpen={onOpen} onAsk={vi.fn()} onMore={vi.fn()} />
    </QueryClientProvider>,
  );
  return { ...r, invoke, onOpen };
}

it('offers a drafted reply plan for approval, by keyboard', async () => {
  const { container } = setup({
    ...base,
    prepared: [{ taskId: 'unhappy:a1', planId: 'plan1', count: 2, status: 'draft' }],
  });
  expect(screen.getByText('2 replies drafted, waiting for your approval')).toBeTruthy();
  const approve = screen.getByRole('button', { name: 'Review & approve' });
  const user = userEvent.setup();
  for (let i = 0; i < 10 && document.activeElement !== approve; i++) await user.tab();
  expect(document.activeElement).toBe(approve);
  await user.keyboard('{Enter}');
  expect(useUi.getState()).toMatchObject({ planDialogOpen: true, selectedPlanId: 'plan1' });
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('drafts replies on demand instead of opening a chat', async () => {
  const { invoke } = setup(base);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: /Let the agent draft replies/ }));
  expect(invoke).toHaveBeenCalledWith('brief.prepareDrafts', {});
  expect(await screen.findByText('Drafting replies…')).toBeTruthy();
});
