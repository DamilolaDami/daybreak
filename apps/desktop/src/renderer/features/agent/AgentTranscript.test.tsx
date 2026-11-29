// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { AskUserRequestSchema } from '@daybreak/contracts';
import { AgentTranscript } from './AgentTranscript';

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.scrollTo = vi.fn();
});
afterEach(cleanup);
it('shows a readable question record once and labels the turn as waiting for input', () => {
  const request = AskUserRequestSchema.parse({
    requestId: '11111111-1111-4111-8111-111111111111',
    turnId: 'turn',
    questions: [{ question: 'Which mode?' }],
  });
  render(
    <AgentTranscript
      messages={[
        {
          id: 'turn',
          role: 'assistant',
          engine: 'codex',
          pending: true,
          parts: [
            { kind: 'tool', id: 'call', name: 'ask_user', status: 'running' },
            { kind: 'question', request },
          ],
        },
      ]}
      pending
      engine="codex"
      canSend
      suggestions={[]}
      onSuggest={() => undefined}
    />,
  );
  expect(screen.getByRole('region', { name: 'Agent questions' })).toBeTruthy();
  expect(screen.queryByText('Waiting for your answers…')).toBeNull();
  expect(screen.queryByText(/is thinking/)).toBeNull();
  expect(screen.getByRole('button', { name: /^Answer$/ })).toBeTruthy();
});
