import { stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import type { App } from '@daybreak/contracts';
import { appError, type AppRepo } from '@daybreak/core';
import { git } from '../shared/git';

/**
 * Link an existing app to its code folder, change it, or unlink it. The
 * folder must be inside a git repository: fix branches, checks and pull
 * requests all work through git. Nothing in the folder is changed.
 */
export async function setAppRepo(
  apps: Pick<AppRepo, 'get' | 'setRepoPath'>,
  input: { appId: string; repoPath: string | null },
  deps: { git?: typeof git } = {},
): Promise<App> {
  if (!apps.get(input.appId)) throw appError('NOT_FOUND', 'App not found');
  const path = input.repoPath;
  if (path !== null) {
    if (!isAbsolute(path)) throw appError('INVALID_INPUT', 'Choose a folder on this Mac.');
    const info = await stat(path).catch(() => null);
    if (!info?.isDirectory()) throw appError('NOT_FOUND', 'That folder doesn’t exist any more.');
    await (deps.git ?? git)(path, ['rev-parse', '--show-toplevel']).catch(() => {
      throw appError(
        'INVALID_INPUT',
        'That folder isn’t in a git repository. Daybreak needs git for fix branches and checks.',
      );
    });
  }
  const saved = apps.setRepoPath(input.appId, path);
  if (!saved) throw appError('NOT_FOUND', 'App not found');
  return saved;
}
