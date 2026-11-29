// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { AskUserRequestSchema } from '@daybreak/contracts';
import { useAgent } from '../../lib/agent-store';
import { AgentComposer } from './AgentComposer';
import { QuestionCard } from './QuestionCard';
import { useQuestionUi } from './question-state';

const request = AskUserRequestSchema.parse({
  requestId: '11111111-1111-4111-8111-111111111111',
  turnId: 'turn',
  questions: [
    {
      question: 'Which mode?',
      options: [{ label: 'Quick', recommended: true }, { label: 'Detailed' }],
    },
    { question: 'Anything to add?' },
  ],
});
afterEach(() => {
  cleanup();
  useAgent.setState({ messages: [], pending: false });
  useQuestionUi.setState({ selectedId: null, collapsedId: null, focusVersion: 0 });
});
function setup() {
  useAgent.setState({ messages: [], pending: false, engine: 'codex' });
  const invoke = vi.fn(async () => ({ ok: true, data: { ok: true } }));
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  const onSend = vi.fn();
  const result = render(
    <QueryClientProvider client={new QueryClient()}>
      <AgentComposer
        engine="codex"
        engines={[]}
        pending={false}
        unavailable={undefined}
        onPickEngine={vi.fn()}
        onSend={onSend}
        onRetryStatus={vi.fn()}
      />
      <QuestionCard request={request} />
    </QueryClientProvider>,
  );
  return { ...result, invoke, onSend, user: userEvent.setup() };
}
it('grows inside the composer and preserves drafts through Back, Escape, and inline reopening', async () => {
  const { user, invoke, container } = setup();
  await user.type(screen.getByLabelText('Message Codex'), 'Keep this unsent note');
  await act(async () => useAgent.getState().onQuestion(request));
  expect(screen.queryByRole('textbox', { name: 'Message Codex' })).toBeNull();
  expect(
    screen.getByRole('form', { name: 'Answer agent questions' }).closest('[data-agent-composer]'),
  ).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Which mode?' })).toBe(document.activeElement);
  await user.tab();
  await user.keyboard(' ');
  expect(screen.getByRole('button', { name: /Quick/ }).getAttribute('aria-pressed')).toBe('true');
  await user.click(screen.getByRole('button', { name: /Next/ }));
  await user.type(screen.getByLabelText('Your answer'), 'Use the small pilot');
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByRole('button', { name: /Quick/ }).getAttribute('aria-pressed')).toBe('true');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('form', { name: 'Answer agent questions' })).toBeNull();
  expect(
    screen.getByLabelText('Message Codex').getAttribute('value') ??
      screen.getByLabelText('Message Codex').textContent,
  ).toContain('Keep this unsent note');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Continue' }));
  expect(invoke).not.toHaveBeenCalledWith('agent.answer', expect.anything());
  await user.click(screen.getByRole('button', { name: /^Answer$/ }));
  expect(screen.getByRole('heading', { name: 'Which mode?' })).toBe(document.activeElement);
  await user.click(screen.getByRole('button', { name: /Next/ }));
  expect(screen.getByLabelText('Your answer').getAttribute('value')).toBe('Use the small pilot');
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations.map(
      (v) => v.id,
    ),
  ).toEqual([]);
  await user.click(screen.getByRole('button', { name: /Send answers/ }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('agent.answer', {
      requestId: request.requestId,
      turnId: 'turn',
      cancelled: false,
      answers: [
        { picked: ['Quick'], custom: null },
        { picked: [], custom: 'Use the small pilot' },
      ],
    }),
  );
  await waitFor(() =>
    expect(screen.queryByRole('form', { name: 'Answer agent questions' })).toBeNull(),
  );
  expect(document.activeElement).toBe(screen.getByLabelText('Message Codex'));
});
it('keeps drafts when switching between queued requests and sends only the selected request', async () => {
  const { user, invoke } = setup();
  const first = { ...request, questions: request.questions.slice(0, 1) };
  const second = AskUserRequestSchema.parse({
    ...first,
    requestId: '22222222-2222-4222-8222-222222222222',
    questions: [
      {
        question: 'Which regions?',
        multi_select: true,
        options: [{ label: 'US' }, { label: 'UK' }],
      },
    ],
  });
  await act(async () => {
    useAgent.getState().onQuestion(first);
    useAgent.getState().onQuestion(second);
  });
  await user.click(screen.getByRole('button', { name: /Quick/ }));
  await act(async () => useQuestionUi.getState().open(second.requestId));
  await user.click(screen.getByRole('button', { name: 'US' }));
  await user.click(screen.getByRole('button', { name: 'UK' }));
  await act(async () => useQuestionUi.getState().open(first.requestId));
  expect(screen.getByRole('button', { name: /Quick/ }).getAttribute('aria-pressed')).toBe('true');
  await act(async () => useQuestionUi.getState().open(second.requestId));
  await user.click(screen.getByRole('button', { name: /Send answers/ }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith(
      'agent.answer',
      expect.objectContaining({
        requestId: second.requestId,
        answers: [{ picked: ['US', 'UK'], custom: null }],
      }),
    ),
  );
});
it('preserves normal message submission when no questions are pending', async () => {
  const { user, onSend } = setup();
  await user.type(screen.getByLabelText('Message Codex'), 'Hello{Enter}');
  expect(onSend).toHaveBeenCalledWith('Hello');
});
