// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, expect, it } from 'vitest';
import { AskUserRequestSchema } from '@daybreak/contracts';
import { QuestionCard } from './QuestionCard';
import { useQuestionUi } from './question-state';

const request = AskUserRequestSchema.parse({
  requestId: '11111111-1111-4111-8111-111111111111',
  turnId: 'turn',
  questions: [
    {
      question: 'Which test mode?',
      header: 'Mode',
      options: [{ label: 'Quick' }, { label: 'Detailed' }],
    },
  ],
});
afterEach(cleanup);
it('keeps the stream compact and opens the composer by keyboard', async () => {
  const user = userEvent.setup();
  const { container } = render(<QuestionCard request={request} />);
  expect(screen.queryByRole('form')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Quick' })).toBeNull();
  expect(screen.getByText('Which test mode?')).toBeTruthy();
  await user.tab();
  await user.keyboard('{Enter}');
  expect(useQuestionUi.getState().selectedId).toBe(request.requestId);
  expect(useQuestionUi.getState().collapsedId).toBeNull();
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
it('keeps the actual question and answer in the saved stream', () => {
  render(
    <QuestionCard
      request={request}
      response={{
        requestId: request.requestId,
        turnId: request.turnId,
        answers: [{ picked: ['Quick'], custom: null }],
        cancelled: false,
      }}
    />,
  );
  expect(screen.getByText('Answered 1 question')).toBeTruthy();
  expect(screen.getByText('Which test mode?')).toBeTruthy();
  expect(screen.getByText('Quick')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});
it('shows a skip without making up an answer', () => {
  render(
    <QuestionCard
      request={request}
      response={{
        requestId: request.requestId,
        turnId: request.turnId,
        answers: [],
        cancelled: true,
      }}
    />,
  );
  expect(screen.getByText('Questions skipped')).toBeTruthy();
  expect(screen.queryByText('Quick')).toBeNull();
});
