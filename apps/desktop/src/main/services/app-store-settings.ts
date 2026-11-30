import { buildAppStoreSettingsPlan } from '@daybreak/agent';
import { readAppStoreSettings } from '@daybreak/connector-app-store-connect';
import type { AppStoreChanges } from '@daybreak/contracts';
import { ascClientFor } from './credentials';
import { appFor, type StoreSetupDeps } from './store-setup';

export async function appStoreSettingsFor(deps: StoreSetupDeps, appId: string) {
  const app = await appFor(deps, appId);
  return readAppStoreSettings(
    await ascClientFor(deps.credentialDb, app.ascCredentialId),
    app.ascAppId,
  );
}

export async function draftAppStoreSettings(
  deps: StoreSetupDeps,
  appId: string,
  changes: AppStoreChanges,
) {
  const app = await appFor(deps, appId);
  const current = await appStoreSettingsFor(deps, appId);
  const plan = await deps.createPlan(
    buildAppStoreSettingsPlan({ appId, appName: app.name, current, changes }),
  );
  return { plan, app };
}
