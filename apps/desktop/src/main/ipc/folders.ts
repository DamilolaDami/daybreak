import { contract } from '@daybreak/contracts';
import { checkGrant, type FolderPlaces } from '../services/granted-folders';
import type { Handlers } from './register';

type Channel = 'folders.list' | 'folders.grant' | 'folders.revoke';

/**
 * Granted folders (ADR 0028). Main picks and checks the folder itself, so the
 * renderer and agents can never name a path to grant.
 */
export function buildFolderHandlers(deps: {
  worker: {
    call(
      channel: 'folders.list' | 'folders.add' | 'folders.revoke',
      input: unknown,
    ): Promise<unknown>;
  };
  places: FolderPlaces;
  pick(): Promise<{ path: string | null }>;
}): Pick<Handlers, Channel> {
  const view = contract['folders.list'].output;
  return {
    'folders.list': async () => view.parse(await deps.worker.call('folders.list', {})),
    'folders.grant': async () => {
      const { path: picked } = await deps.pick();
      if (!picked)
        return { ...view.parse(await deps.worker.call('folders.list', {})), added: null };
      const folder = await checkGrant(picked, deps.places);
      return { ...view.parse(await deps.worker.call('folders.add', folder)), added: folder.path };
    },
    'folders.revoke': async (input) => view.parse(await deps.worker.call('folders.revoke', input)),
  };
}
