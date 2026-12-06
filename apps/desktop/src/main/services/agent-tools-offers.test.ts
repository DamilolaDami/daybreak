import { expect, it, vi } from 'vitest';
import type { App, Plan } from '@daybreak/contracts';
import { buildOfferTools } from './agent-tools-offers';

vi.mock('./credentials', () => ({ ascClientFor: async () => ({}) }));
vi.mock('@daybreak/connector-app-store-connect', () => ({
  readOffers: async () => ({
    offerCodes: [{ name: 'Podcast 50' }],
    winBackOffers: [{ offerId: 'come_back_1' }],
  }),
  readExperiments: async () => [{ name: 'Icons' }],
}));

const app = {
  id: '00000000-0000-4000-8000-0000000000a1',
  name: 'Tally',
  ascAppId: '123',
  ascCredentialId: 'c1',
} as App;

it('drafts offers as a plan for review, marking ones that already exist', async () => {
  const reviewPlan = vi.fn(async () => ({ status: 'drafted' }));
  const tool = buildOfferTools({
    listApps: async () => [app],
    credentialDb: {} as never,
    createPlan: async (p: Plan) => p,
    interactions: { reviewPlan } as never,
    now: () => Date.UTC(2026, 11, 6),
  }).find((t) => t.name === 'propose_offers');
  if (!tool) throw new Error('missing tool');
  expect(tool.readOnly).toBe(false);
  await tool.run(
    tool.input.parse({
      appId: app.id,
      offerCodes: [
        {
          productId: 'pro.monthly',
          name: 'Podcast 50',
          customers: ['NEW'],
          offerMode: 'FREE_TRIAL',
          duration: 'ONE_MONTH',
        },
      ],
      tests: [{ name: 'Icons', trafficPercent: 20, treatments: [{ name: 'Blue' }] }],
    }),
  );
  const [plan, appName, summary] = reviewPlan.mock.calls[0] as unknown as [Plan, string, string];
  expect(appName).toBe('Tally');
  expect(plan.steps.map((s) => s.change)).toEqual(['unchanged', 'update']);
  expect(summary).toBe('1 change to offers and tests to review');
});
