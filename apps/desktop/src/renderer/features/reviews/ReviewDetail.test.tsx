// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { contract, type Output } from '@daybreak/contracts';
import { ReviewDetail } from './ReviewDetail';
import { useUi } from '../../lib/ui-store';

const reviewId = '11111111-1111-4111-8111-111111111111';
const detail: Output<'reviews.detail'> = {
  review: {
    id: reviewId,
    appId: '22222222-2222-4222-8222-222222222222',
    store: 'google_play',
    storeReviewId: 'r1',
    rating: 2,
    title: 'Crash',
    body: 'Se cierra al abrir.',
    locale: 'es',
    territory: null,
    appVersion: null,
    author: 'Alex',
    createdAt: 1,
    status: 'drafted',
  },
  work: {
    sourceKey: 'source',
    analysis: {
      category: 'bug',
      sentiment: 'negative',
      language: 'Spanish',
      translatedTitle: 'Crash',
      translatedBody: 'Closes on opening.',
    },
    draft: { body: 'Sentimos el problema.', version: 1, model: 'codex' },
    plan: null,
  },
};
const plan = {
  id: '33333333-3333-4333-8333-333333333333',
  appId: detail.review.appId,
  title: 'Reply',
  goal: 'Reply',
  kind: 'replies',
  status: 'draft',
  steps: [],
  confirmedDestructive: [],
  createdAt: 1,
  approvedAt: null,
};
afterEach(cleanup);
function setup(value = detail) {
  const invoke = vi.fn(async (channel: string, raw: unknown) => {
    if (channel === 'reviews.detail') return { ok: true, data: value };
    if (channel === 'reviews.prepareReply') return { ok: true, data: plan };
    if (channel === 'reviews.saveDraft') {
      const input = contract['reviews.saveDraft'].input.parse(raw);
      return {
        ok: true,
        data: {
          ...value.work,
          draft: { body: input.body, version: input.expectedVersion + 1, model: null },
        },
      };
    }
    return { ok: true, data: { ok: true } };
  });
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const result = render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ReviewDetail reviewId={reviewId} />
    </QueryClientProvider>,
  );
  return { ...result, invoke, user: userEvent.setup() };
}
it('edits and saves a local draft with optimistic version checks and keyboard controls', async () => {
  const { user, invoke, container } = setup();
  const field = await screen.findByLabelText('Reply text');
  expect(screen.getByText('Closes on opening.')).toBeTruthy();
  await user.clear(field);
  await user.type(field, 'Gracias por avisarnos.');
  expect(screen.getByRole('button', { name: 'Review & post' }).getAttribute('aria-disabled')).toBe(
    'true',
  );
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('reviews.saveDraft', {
      reviewId,
      sourceKey: 'source',
      expectedVersion: 1,
      body: 'Gracias por avisarnos.',
    }),
  );
  expect(invoke).not.toHaveBeenCalledWith('plans.approve', expect.anything());
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations.map(
      (v) => v.id,
    ),
  ).toEqual([]);
});
it('opens the existing human approval dialog instead of posting directly', async () => {
  const { user, invoke } = setup();
  await screen.findByLabelText('Reply text');
  await user.click(screen.getByRole('button', { name: 'Review & post' }));
  await waitFor(() => expect(useUi.getState().selectedPlanId).toBe(plan.id));
  expect(invoke).toHaveBeenCalledWith('reviews.prepareReply', { reviewId, expectedVersion: 1 });
  expect(invoke).not.toHaveBeenCalledWith('plans.approve', expect.anything());
});
it('keeps active-plan text read-only and blocks skip or save', async () => {
  const { user, invoke } = setup({
    ...detail,
    work: { ...detail.work, plan: { id: plan.id, status: 'approved' } },
  });
  const field = await screen.findByLabelText('Reply text');
  expect(field.hasAttribute('readonly')).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Skip review' }));
  expect(invoke).not.toHaveBeenCalledWith('reviews.ignore', expect.anything());
});
it('enforces the Google Play character limit with a focusable explanation', async () => {
  const { user } = setup();
  await user.type(await screen.findByLabelText('Reply text'), 'x'.repeat(351));
  const save = screen.getByRole('button', { name: 'Save draft' });
  expect(save.getAttribute('aria-disabled')).toBe('true');
  expect(screen.getByRole('alert').textContent).toContain('Shorten');
  save.focus();
  await user.tab({ shift: true });
  await user.tab();
  const tip = screen
    .getAllByRole('tooltip', { hidden: true })
    .find((t) => t.textContent?.includes('Enter a reply within the store limit'));
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
});
