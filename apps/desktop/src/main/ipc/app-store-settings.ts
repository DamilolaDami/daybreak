import { appStoreSettingsFor, draftAppStoreSettings } from '../services/app-store-settings';
import type { StoreSetupDeps } from '../services/store-setup';
import type { Handlers } from './register';

export function buildAppStoreSettingsHandlers(
  deps: StoreSetupDeps,
): Pick<Handlers, 'store.appInfo' | 'appInfo.propose'> {
  return {
    'store.appInfo': ({ appId }) => appStoreSettingsFor(deps, appId),
    'appInfo.propose': async ({ appId, changes }) =>
      (await draftAppStoreSettings(deps, appId, changes)).plan,
  };
}
