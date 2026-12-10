import { expect, it, vi } from 'vitest';
import { AppStoreSettingsSchema, type App } from '@daybreak/contracts';
import { makeAgentInteractions } from './agent-interactions';
import { buildAppStoreTools } from './agent-tools-app-store';
import type { AgentToolDeps } from './agent-tools';

vi.mock('electron', () => ({ BrowserWindow: {}, dialog: {} }));
vi.mock('./app-store-settings', () => ({
  appStoreSettingsFor: vi.fn(async () =>
    AppStoreSettingsSchema.parse({
      infoId: 'info',
      state: 'PREPARE_FOR_SUBMISSION',
      editable: true,
      primaryCategory: 'UTILITIES',
      secondaryCategory: null,
      categories: [],
      ageRating: null,
      declarationId: 'age',
      answers: {},
    }),
  ),
  draftAppStoreSettings: vi.fn(async () => ({ plan: { id: 'plan' }, app: { name: 'Example' } })),
}));
vi.mock('./screenshots', () => ({
  screenshotsFor: vi.fn(async () => ({ sets: [] })),
  draftScreenshotPlan: vi.fn(async () => ({ id: 'shot-plan' })),
}));
vi.mock('./screenshot-assets', () => ({
  listScreenshotAssets: vi.fn(async () => ({
    files: [{ path: 'exports/screen.png', width: 1290, height: 2796, size: 1000 }],
    truncated: false,
  })),
  prepareScreenshotOrder: vi.fn(async () => [{ id: 'existing' }, { stagedId: 'a'.repeat(64) }]),
}));
const app: App = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Example',
  bundleId: null,
  packageName: null,
  ascAppId: 'apple',
  ascCredentialId: 'key',
  playCredentialId: null,
  repoPath: '/linked/app',
  createdAt: 0,
};
function setup() {
  const interactions = makeAgentInteractions({ broadcast: vi.fn(), getPlan: vi.fn() });
  vi.spyOn(interactions, 'reviewPlan').mockResolvedValue({ status: 'waiting-for-approval' });
  const deps: AgentToolDeps = {
    folderPlaces: { home: '/home/test', userData: '/home/test/data' },
    interactions,
    listApps: async () => [app],
    listCredentials: vi.fn(),
    createPlan: vi.fn(),
    broadcast: vi.fn(),
    worker: vi.fn(),
    reviewsByIds: vi.fn(),
    credentialDb: { get: vi.fn(), save: vi.fn(), list: vi.fn(), findByFingerprint: vi.fn() },
    staging: { dir: '/staged', staged: vi.fn(), pick: vi.fn(), stage: vi.fn() },
  };
  return { deps, tools: buildAppStoreTools(deps) };
}
it('stages linked-folder images and proposes an ordered set, without a picker or direct store write', async () => {
  const { deps, tools } = setup();
  const tool = tools.find((t) => t.name === 'propose_screenshots');
  if (!tool) throw new Error('Missing tool');
  const input = tool.input.parse({
    appId: app.id,
    locale: 'en-US',
    displayType: 'APP_IPHONE_67',
    order: [{ id: 'existing' }, { path: 'exports/screen.png' }],
  });
  await tool.run(input);
  const { draftScreenshotPlan } = await import('./screenshots');
  const { prepareScreenshotOrder } = await import('./screenshot-assets');
  expect(prepareScreenshotOrder).toHaveBeenCalledWith(
    deps.staging,
    '/linked/app',
    'APP_IPHONE_67',
    [{ id: 'existing' }, { path: 'exports/screen.png' }],
    expect.any(Function),
  );
  expect(draftScreenshotPlan).toHaveBeenCalledWith(deps, deps.staging, {
    appId: app.id,
    locale: 'en-US',
    displayType: 'APP_IPHONE_67',
    order: [{ id: 'existing' }, { stagedId: 'a'.repeat(64) }],
  });
  expect(deps.staging?.pick).not.toHaveBeenCalled();
  expect(deps.interactions.reviewPlan).toHaveBeenCalledWith(
    { id: 'shot-plan' },
    'Example',
    expect.any(String),
  );
  expect(tool.readOnly).toBe(false);
});
it('routes questionnaire proposals through review and validates unknown fields', async () => {
  const { deps, tools } = setup();
  const tool = tools.find((t) => t.name === 'propose_app_store_settings');
  if (!tool) throw new Error('Missing tool');
  expect(
    tool.input.safeParse({ appId: app.id, changes: { answers: { invented: false } } }).success,
  ).toBe(false);
  await tool.run(tool.input.parse({ appId: app.id, changes: { answers: { gambling: false } } }));
  expect(deps.interactions.reviewPlan).toHaveBeenCalledWith(
    { id: 'plan' },
    'Example',
    expect.any(String),
  );
  expect(tools.filter((t) => t.name.startsWith('get_')).every((t) => t.readOnly)).toBe(true);
});
