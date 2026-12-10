import { expect, it, vi } from 'vitest';
import type { App, Plan } from '@daybreak/contracts';
import { buildStorePageTools } from './agent-tools-store-pages';

vi.mock('./credentials', () => ({ ascClientFor: async () => ({}) }));
vi.mock('@daybreak/connector-app-store-connect', () => ({
  readAppEvents: async () => [],
  readCustomProductPages: async () => [
    {
      id: 'p1',
      name: 'Runners',
      url: null,
      visible: false,
      version: { id: 'pv1', state: 'PREPARE_FOR_SUBMISSION', localizations: [] },
    },
  ],
  readPageTests: async () => [
    {
      id: 't1',
      name: 'Icons',
      state: 'ACCEPTED',
      trafficProportion: 20,
      startDate: null,
      endDate: null,
      treatments: [{ id: 'tr1', name: 'Blue' }],
      // Extra fields from the store never reach the agent.
      secret: 'x',
    },
  ],
}));

const app = {
  id: '00000000-0000-4000-8000-0000000000a1',
  name: 'Stride',
  ascAppId: '123',
  ascCredentialId: 'c1',
} as App;
const tools = (reviewPlan = vi.fn(async () => ({ status: 'drafted' }))) =>
  buildStorePageTools({
    listApps: async () => [app],
    credentialDb: {} as never,
    createPlan: async (p: Plan) => p,
    interactions: { reviewPlan } as never,
  });

it('reads events, pages and tests through the contract schemas', async () => {
  const tool = tools().find((t) => t.name === 'get_store_pages');
  if (!tool) throw new Error('missing tool');
  expect(tool.readOnly).toBe(true);
  const out = (await tool.run(tool.input.parse({ appId: app.id }))) as {
    tests: Record<string, unknown>[];
  };
  expect(out.tests[0]).not.toHaveProperty('secret');
});

it('drafts page and test changes as one plan for review', async () => {
  const reviewPlan = vi.fn(async () => ({ status: 'drafted' }));
  const tool = tools(reviewPlan).find((t) => t.name === 'propose_store_pages');
  if (!tool) throw new Error('missing tool');
  expect(tool.readOnly).toBe(false);
  await tool.run(
    tool.input.parse({
      appId: app.id,
      pages: [
        {
          pageId: 'p1',
          name: 'Runners',
          localizations: [{ locale: 'en-US', promotionalText: 'Go' }],
        },
      ],
      tests: [{ testId: 't1', action: 'start' }],
    }),
  );
  const [plan, appName, summary] = reviewPlan.mock.calls[0] as unknown as [Plan, string, string];
  expect(appName).toBe('Stride');
  expect(plan.kind).toBe('store-pages');
  expect(summary).toBe('2 changes to events and product pages to review');
});
