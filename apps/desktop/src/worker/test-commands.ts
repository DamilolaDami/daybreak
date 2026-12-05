import { contract } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { TestCommandRepo } from '@daybreak/db';

/** Worker handlers for each app's test command. Only the user's settings call set. */
export function testCommandHandlers(repo: TestCommandRepo, appExists: (id: string) => boolean) {
  return {
    'apps.testCommand': (raw: unknown) => ({
      testCommand: repo.get(contract['apps.testCommand'].input.parse(raw).appId),
    }),
    'apps.setTestCommand': (raw: unknown) => {
      const q = contract['apps.setTestCommand'].input.parse(raw);
      if (!appExists(q.appId)) throw appError('NOT_FOUND', 'This app is no longer in Daybreak.');
      return { testCommand: repo.set(q.appId, q.testCommand) };
    },
  };
}
