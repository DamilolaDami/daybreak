import { describe, expect, it } from 'vitest';
import { AskUserInputSchema, AskUserRequestSchema, AskUserResponseSchema } from './interaction';
import { AppEventSchema } from './events';
import { ChatMessageSchema, contract } from './ipc';

const id = '11111111-1111-4111-8111-111111111111';
describe('human input boundaries', () => {
  it('round-trips live events, saved cards, answers and question recovery', () => {
    const request = AskUserRequestSchema.parse({
      requestId: id,
      turnId: 'turn',
      questions: [{ question: 'Price?' }],
    });
    const response = AskUserResponseSchema.parse({
      requestId: id,
      turnId: 'turn',
      answers: [{ picked: [], custom: '$4.99' }],
      cancelled: false,
    });
    expect(AppEventSchema.parse({ type: 'agent.question', request })).toEqual({
      type: 'agent.question',
      request,
    });
    expect(contract['agent.answer'].input.parse(response)).toEqual(response);
    expect(
      contract['agent.questions'].output.parse({ turnId: 'turn', questions: [request] }).questions,
    ).toEqual([request]);
    const card = { kind: 'question', request, response };
    expect(
      ChatMessageSchema.parse({ id: 'm1', role: 'assistant', engine: 'claude', parts: [card] })
        .parts,
    ).toEqual([card]);
  });
  it('rejects invalid question batches and ambiguous options', () => {
    expect(AskUserInputSchema.safeParse({ questions: [] }).success).toBe(false);
    expect(
      AskUserInputSchema.safeParse({
        questions: Array.from({ length: 5 }, () => ({ question: '?' })),
      }).success,
    ).toBe(false);
    expect(
      AskUserInputSchema.safeParse({
        questions: [{ question: '?', options: [{ label: 'Same' }, { label: 'Same' }] }],
      }).success,
    ).toBe(false);
    expect(
      AskUserInputSchema.safeParse({
        questions: [
          {
            question: '?',
            options: [
              { label: 'A', recommended: true },
              { label: 'B', recommended: true },
            ],
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      ChatMessageSchema.safeParse({
        id: 'm',
        role: 'assistant',
        engine: 'claude',
        parts: [{ kind: 'question', request: {} }],
      }).success,
    ).toBe(false);
  });
});
