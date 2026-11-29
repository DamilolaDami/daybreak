import { contract } from '@daybreak/contracts';
import type { makeUpdateChecker } from '../services/updates';
import type { Handlers } from './register';

export function buildUpdateHandlers(
  updater: ReturnType<typeof makeUpdateChecker>,
): Pick<Handlers, 'updates.check' | 'updates.download' | 'updates.install'> {
  return {
    'updates.check': async ({ force }) =>
      contract['updates.check'].output.parse(await updater.check(force)),
    'updates.download': async () =>
      contract['updates.download'].output.parse(await updater.download()),
    'updates.install': async () =>
      contract['updates.install'].output.parse(await updater.install()),
  };
}
