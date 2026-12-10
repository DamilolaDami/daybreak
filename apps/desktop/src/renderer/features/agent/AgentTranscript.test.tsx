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

it('folds repeated calls to one tool into a single row that expands to each call', async () => {
  const tool = (id: string, name: string, status: 'done' | 'error') => ({
    kind: 'tool' as const,
    id,
    name,
    status,
    input: { path: `/folder/${id}` },
    output: status === 'error' ? 'Rate limited' : 'ok',
  });
  render(
    <AgentTranscript
      messages={[
        {
          id: 'turn',
          role: 'assistant',
          engine: 'claude',
          parts: [
            tool('a', 'search_repo', 'done'),
            tool('b', 'search_repo', 'done'),
            tool('c', 'get_screenshots', 'error'),
            tool('d', 'search_repo', 'error'),
            tool('e', 'get_screenshots', 'error'),
          ],
        },
      ]}
      pending={false}
      engine="claude"
      canSend
      suggestions={[]}
      onSuggest={() => undefined}
    />,
  );
  const rows = [...document.querySelectorAll('.chat-activity > details > summary')];
  expect(rows.map((r) => r.textContent)).toEqual([
    'Searched your code×3· 1 failed›Show each call',
    'Reading App Store screenshots failed×2›Show each call',
  ]);
  // Each call is still there, one level down, with its own details.
  expect(rows[0]?.parentElement?.querySelectorAll(':scope > div > details')).toHaveLength(3);
  expect(screen.getAllByText('Searching your code failed')).toHaveLength(1);
});
