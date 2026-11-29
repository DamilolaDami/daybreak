import { contract, type AppEvent } from '@daybreak/contracts';
import { toAppError } from '@daybreak/core';
import type { AgentInteractions } from '../services/agent-interactions';
import type { WorkerChannel, InternalChannel } from '../../shared/worker-protocol';
import type { Handlers } from './register';

type AgentChannels = 'agent.send' | 'agent.answer' | 'agent.questions' | 'agent.cancel';
export function buildAgentHandlers(deps: {
  worker: { call(channel: WorkerChannel | InternalChannel, input: unknown): Promise<unknown> };
  interactions: AgentInteractions;
  broadcast(event: AppEvent): void;
}): Pick<Handlers, AgentChannels> {
  return {
    'agent.send': async (input) => {
      deps.interactions.begin(input.turnId);
      try {
        const reply = contract['agent.send'].output.parse(
          await deps.worker.call('agent.send', input),
        );
        deps.broadcast({
          type: 'agent.finished',
          cancelled: deps.interactions.currentTurn() !== input.turnId,
          turnId: input.turnId,
          sessionId: reply.sessionId,
          text: reply.text,
          error: null,
        });
        return reply;
      } catch (err) {
        deps.broadcast({
          type: 'agent.finished',
          cancelled: deps.interactions.currentTurn() !== input.turnId,
          turnId: input.turnId,
          sessionId: input.sessionId,
          text: '',
          error: toAppError(err).message,
        });
        throw err;
      } finally {
        deps.interactions.end(input.turnId);
      }
    },
    'agent.answer': async (input) => deps.interactions.answer(input),
    'agent.questions': async () => ({
      turnId: deps.interactions.currentTurn(),
      questions: deps.interactions.list(),
    }),
    'agent.cancel': async (input) => {
      deps.interactions.end(input.turnId);
      await deps.worker.call('agent.cancel', input);
      return { ok: true };
    },
  };
}
