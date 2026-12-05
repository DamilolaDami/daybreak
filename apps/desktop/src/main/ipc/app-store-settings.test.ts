import { expect, it, vi } from 'vitest';
import { contract } from '@daybreak/contracts';
import { buildAppStoreSettingsHandlers } from './app-store-settings';
import type { StoreSetupDeps } from '../services/store-setup';

vi.mock('../services/app-store-settings', () => ({
  appStoreSettingsFor: vi.fn(async () => ({
    infoId: null,
    state: null,
    editable: false,
    primaryCategory: null,
    secondaryCategory: null,
    categories: [],
    ageRating: null,
    declarationId: null,
    answers: {},
  })),
  draftAppStoreSettings: vi.fn(async () => ({ plan: { id: 'plan' } })),
}));
const deps: StoreSetupDeps = {
  listApps: vi.fn(),
  credentialDb: { get: vi.fn(), save: vi.fn(), findByFingerprint: vi.fn(), list: vi.fn() },
  createPlan: vi.fn(),
  reviewsByIds: vi.fn(),
};

it('round-trips the settings contract and passes validated proposals to the shared service', async () => {
  const { draftAppStoreSettings } = await import('../services/app-store-settings');
  const handlers = buildAppStoreSettingsHandlers(deps);
  const appId = '11111111-1111-4111-8111-111111111111';
  const input = contract['store.appInfo'].input.parse({ appId });
  const output = await handlers['store.appInfo'](input);
  expect(contract['store.appInfo'].output.parse(JSON.parse(JSON.stringify(output)))).toEqual(
    output,
  );
  expect(
    contract['appInfo.propose'].input.safeParse({ appId, changes: { answers: { gambling: 'no' } } })
      .success,
  ).toBe(false);
  const change = contract['appInfo.propose'].input.parse({
    appId,
    changes: { answers: { gambling: false } },
  });
  await handlers['appInfo.propose'](change);
  expect(draftAppStoreSettings).toHaveBeenCalledWith(deps, appId, { answers: { gambling: false } });
});
