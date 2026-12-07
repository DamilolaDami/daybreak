import { expect, it, vi } from 'vitest';
import type { App, Plan } from '@daybreak/contracts';
import { buildShipTools } from './agent-tools-ship';

vi.mock('./repo-read', () => ({
  headCommit: async () => ({ sha: 'c'.repeat(40), branch: 'main' }),
}));
vi.mock('../../shared/git', () => ({ git: async () => 'Add widgets\n' }));

const APP = '00000000-0000-4000-8000-000000000001';
const build = { argv: ['./gradlew', 'bundleRelease'], timeoutMinutes: 45, copyFiles: [] };

function setup(app: Partial<App> = {}) {
  const plans: Plan[] = [];
  const reviewPlan = vi.fn(async () => ({ status: 'draft' }));
  const [tool] = buildShipTools({
    listApps: async () => [
      {
        id: APP,
        name: 'Fernly',
        repoPath: '/code/fernly',
        playCredentialId: 'p1',
        packageName: 'com.fernly',
        ascCredentialId: 'a1',
        ascAppId: '123',
        ...app,
      } as App, // only the fields the tool reads
    ],
    credentialDb: {} as never,
    createPlan: async (p) => (plans.push(p), p),
    interactions: { reviewPlan } as never,
    worker: async () => ({
      builds: { app_store: null, google_play: { ...build, artifact: 'build' } },
      suggestions: [],
    }),
  });
  if (!tool) throw new Error('missing tool');
  return { tool, plans, reviewPlan };
}

it('drafts a Google Play ship plan at the default 10% rollout', async () => {
  const s = setup();
  await s.tool.run(s.tool.input.parse({ appId: APP, store: 'google_play' }));
  expect(s.plans[0]).toMatchObject({
    kind: 'ship',
    title: 'Ship Fernly to Google Play (10% of users)',
  });
  expect(s.reviewPlan).toHaveBeenCalledWith(
    s.plans[0],
    'Fernly',
    'Ship ccccccc to 10% of Google Play users',
  );
});

it('says where to set up a build when there is none', async () => {
  const s = setup();
  await expect(
    s.tool.run(
      s.tool.input.parse({
        appId: APP,
        store: 'app_store',
        versionString: '1.2.0',
        usesNonExemptEncryption: false,
      }),
    ),
  ).rejects.toThrow(/Settings → Apps → Commands/);
});

it('needs a Play connection for Google Play', async () => {
  const s = setup({ packageName: null });
  await expect(
    s.tool.run(s.tool.input.parse({ appId: APP, store: 'google_play' })),
  ).rejects.toThrow(/isn’t connected to Google Play/);
});
