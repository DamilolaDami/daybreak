import { contract } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { Handlers } from './register';

export function buildAppRemovalHandlers(
  worker: { call(channel: 'apps.remove', input: unknown): Promise<unknown> },
  interactions: { currentTurn(): string | null },
): Pick<Handlers, 'apps.remove'> {
  return {
    'apps.remove': async (input) => {
      const parsed = contract['apps.remove'].input.parse(input);
      if (interactions.currentTurn())
        throw appError(
          'UNAVAILABLE',
          'Finish or stop the current agent turn before removing an app.',
        );
      return contract['apps.remove'].output.parse(await worker.call('apps.remove', parsed));
    },
  };
}
