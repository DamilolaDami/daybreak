import { contract, sameCommand, type App, type CommandSuggestion } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { AppCommandRepo } from '@daybreak/db';
import { suggestForRepo } from './command-detect';

/** Settings handlers for an app's command list (ADR 0022): read, save, remove. */
export function commandListHandlers(deps: {
  app(id: string): App | null;
  commands: AppCommandRepo;
  suggest?: (repo: string) => Promise<CommandSuggestion[]>;
}) {
  return {
    'apps.commands': async (raw: unknown) => {
      const { appId } = contract['apps.commands'].input.parse(raw);
      const app = deps.app(appId);
      if (!app) throw appError('NOT_FOUND', 'This app is no longer in Daybreak.');
      const commands = deps.commands.list(appId);
      const found = app.repoPath
        ? await (deps.suggest ?? suggestForRepo)(app.repoPath).catch(() => [])
        : [];
      return {
        commands,
        suggestions: found.filter((s) => !commands.some((c) => sameCommand(c, s))),
      };
    },
    'apps.saveCommand': (raw: unknown) => {
      const q = contract['apps.saveCommand'].input.parse(raw);
      if (!deps.app(q.appId)) throw appError('NOT_FOUND', 'This app is no longer in Daybreak.');
      const duplicate = deps.commands
        .list(q.appId)
        .find((c) => c.id !== q.id && sameCommand(c, q.command));
      if (duplicate)
        throw appError(
          'INVALID_INPUT',
          `That command is already on the list as “${duplicate.label}”.`,
        );
      return deps.commands.save(q.appId, q.id, q.command);
    },
    'apps.removeCommand': (raw: unknown) => {
      const q = contract['apps.removeCommand'].input.parse(raw);
      deps.commands.remove(q.appId, q.id);
      return { ok: true as const };
    },
  };
}
