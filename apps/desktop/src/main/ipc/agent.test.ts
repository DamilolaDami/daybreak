import { describe, expect, it, vi } from 'vitest';
import { contract, AppEventSchema, AskUserInputSchema, type AppEvent } from '@daybreak/contracts';
import { makeAgentInteractions } from '../services/agent-interactions';
import { buildAgentHandlers } from './agent';

it('round-trips question state and answers through the typed IPC handlers', async () => {
  const events: AppEvent[] = [];
  const broadcast = (event: AppEvent) => {
    events.push(AppEventSchema.parse(event));
  };
  const interactions = makeAgentInteractions({ broadcast, getPlan: vi.fn() });
  const worker = { call: vi.fn(async () => ({ ok: true })) };
  const handlers = buildAgentHandlers({ interactions, worker, broadcast });
  interactions.begin('turn');
  const pending = interactions.ask(
    AskUserInputSchema.parse({ questions: [{ question: 'Price?' }] }),
  );
  const state = contract['agent.questions'].output.parse(await handlers['agent.questions']({}));
  const request = state.questions[0];
  if (!request) throw new Error('No request');
  const reply = contract['agent.answer'].input.parse({
    requestId: request.requestId,
    turnId: 'turn',
    answers: [{ picked: [], custom: '$4.99' }],
    cancelled: false,
  });
  expect(contract['agent.answer'].output.parse(await handlers['agent.answer'](reply))).toEqual({
    ok: true,
  });
  expect(await pending).toMatchObject({ status: 'answered' });
  expect(worker.call).not.toHaveBeenCalled();
  expect(events.at(-1)?.type).toBe('agent.answered');
});

describe('agent turn handlers', () => {
  it('scopes requests to the turn and clears them on success or failure', async () => {
    const broadcast = vi.fn();
    const interactions = makeAgentInteractions({ broadcast, getPlan: vi.fn() });
    const worker = {
      call: vi.fn(async () => ({
        text: 'Done',
        sessionId: 's',
        usage: { inputTokens: 0, outputTokens: 0 },
        durationMs: 1,
      })),
    };
    const handlers = buildAgentHandlers({ interactions, worker, broadcast });
    const input = contract['agent.send'].input.parse({
      engine: 'claude',
      turnId: 'turn',
      message: 'Hello',
    });
    expect(await handlers['agent.send'](input)).toMatchObject({ text: 'Done' });
    expect(interactions.currentTurn()).toBeNull();
    expect(broadcast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'agent.finished', turnId: 'turn' }),
    );
    worker.call.mockRejectedValueOnce(new Error('private provider details'));
    await expect(handlers['agent.send'](input)).rejects.toThrow();
    expect(JSON.stringify(broadcast.mock.calls)).not.toContain('private provider details');
    expect(interactions.currentTurn()).toBeNull();
  });
  it('cancels pending requests before asking the worker to stop the CLI', async () => {
    const interactions = makeAgentInteractions({ broadcast: vi.fn(), getPlan: vi.fn() });
    const worker = { call: vi.fn(async () => ({ ok: true })) };
    const handlers = buildAgentHandlers({ interactions, worker, broadcast: vi.fn() });
    interactions.begin('turn');
    const pending = interactions.ask(
      AskUserInputSchema.parse({ questions: [{ question: 'Price?' }] }),
    );
    const input = contract['agent.cancel'].input.parse({ turnId: 'turn' });
    expect(contract['agent.cancel'].output.parse(await handlers['agent.cancel'](input))).toEqual({
      ok: true,
    });
    expect(await pending).toMatchObject({ status: 'skipped' });
    expect(worker.call).toHaveBeenCalledWith('agent.cancel', input);
  });
});

it('marks a cancelled turn even if the worker later returns a successful response', async () => {
  const broadcast = vi.fn();
  const interactions = makeAgentInteractions({ broadcast, getPlan: vi.fn() });
  let finish: (value: unknown) => void = () => undefined;
  const reply = new Promise<unknown>((resolve) => {
    finish = resolve;
  });
  const worker = {
    call: vi.fn(async (channel: string) => (channel === 'agent.send' ? reply : { ok: true })),
  };
  const handlers = buildAgentHandlers({ interactions, worker, broadcast });
  const input = contract['agent.send'].input.parse({
    engine: 'claude',
    turnId: 'turn',
    message: 'Hello',
  });
  const pending = handlers['agent.send'](input);
  await handlers['agent.cancel']({ turnId: 'turn' });
  finish({
    text: 'Done',
    sessionId: 's',
    usage: { inputTokens: 0, outputTokens: 0 },
    durationMs: 1,
  });
  await pending;
  expect(broadcast).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'agent.finished', turnId: 'turn', cancelled: true }),
  );
});
