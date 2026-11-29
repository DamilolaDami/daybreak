// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { AskUserInputSchema, type AskUserRequest } from '@daybreak/contracts';
import { QuestionComposer } from './QuestionComposer';

const request: AskUserRequest = {
  ...AskUserInputSchema.parse({
    questions: [
      {
        question: 'When should it release?',
        options: [{ label: 'Manually', recommended: true }, { label: 'Immediately' }],
      },
    ],
  }),
  turnId: 'turn',
  requestId: '11111111-1111-4111-8111-111111111111',
};
afterEach(cleanup);
function setup() {
  const invoke = vi.fn(async () => ({ ok: true, data: { ok: true } }));
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const result = render(
    <QueryClientProvider client={queryClient}>
      <QuestionComposer request={request} engine="codex" expanded remaining={1} />
    </QueryClientProvider>,
  );
  return { ...result, invoke, user: userEvent.setup() };
}
it('has no default answer, supports keyboard selection, and sends validated answers', async () => {
  const { user, invoke, container } = setup();
  const send = screen.getByRole('button', { name: /Send answers/ });
  expect(send.getAttribute('aria-disabled')).toBe('true');
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /Manually/ }));
  await user.keyboard(' ');
  expect(screen.getByRole('button', { name: /Manually/ }).getAttribute('aria-pressed')).toBe(
    'true',
  );
  expect(screen.getByRole('button', { name: 'Immediately' }).getAttribute('aria-pressed')).toBe(
    'false',
  );
  const { violations } = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(violations.map((v) => v.id)).toEqual([]);
  await user.click(screen.getByRole('button', { name: /Send answers/ }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('agent.answer', {
      requestId: request.requestId,
      turnId: 'turn',
      answers: [{ picked: ['Manually'], custom: null }],
      cancelled: false,
    }),
  );
});
it('accepts a written answer and allows skipping without fabricating choices', async () => {
  const { user, invoke } = setup();
  await user.click(screen.getByRole('button', { name: 'Write an answer' }));
  await user.type(screen.getByLabelText('Your answer'), 'Next Friday');
  await user.click(screen.getByRole('button', { name: /Send answers/ }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith(
      'agent.answer',
      expect.objectContaining({ answers: [{ picked: [], custom: 'Next Friday' }] }),
    ),
  );
});
it('skips unanswered questions and shows mutation errors for retry', async () => {
  const { user, invoke } = setup();
  invoke.mockRejectedValueOnce(new Error('offline'));
  await user.click(screen.getByRole('button', { name: 'Skip' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Skip' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenLastCalledWith('agent.answer', {
      requestId: request.requestId,
      turnId: 'turn',
      answers: [],
      cancelled: true,
    }),
  );
});
it('shows disabled-action tooltips on keyboard focus and dismisses them with Escape', async () => {
  const { user } = setup();
  screen.getByRole('button', { name: /Send answers/ }).focus();
  // Testing Library focus() does not set :focus-visible consistently; a real tab does.
  await user.tab({ shift: true });
  await user.tab();
  const tooltip = screen
    .getAllByRole('tooltip', { hidden: true })
    .find((tip) => tip.textContent?.includes('Choose an option or write an answer'));
  if (!tooltip) throw new Error('No disabled-action tooltip');
  expect(tooltip.textContent).toContain('Choose an option or write an answer');
  expect(tooltip.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tooltip.hasAttribute('data-open')).toBe(false);
});
