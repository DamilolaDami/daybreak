import { z } from 'zod';
import { buildPriceChangePlan, defineTool } from '@daybreak/agent';
import { PriceChangeSchema } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { AgentInteractions } from './agent-interactions';
import { catalogFor, playCatalogFor, type StoreSetupDeps } from './store-setup';

/** Price changes for new subscribers, as plans that need a second confirmation. */
export function buildPriceTools(deps: StoreSetupDeps & { interactions: AgentInteractions }) {
  return [
    defineTool({
      name: 'propose_price_change',
      title: 'Drafting a price change',
      description:
        'Draft a plan to change live subscriptions’ prices for NEW subscribers only: a new US price, with other territories at the store’s converted price. People already subscribed keep their price in both stores. App Store changes can start on a date. Every change needs the user’s second confirmation. Only when the user asks to change a price; read get_store_catalog / get_play_subscriptions first and say what changes.',
      readOnly: false,
      input: z.object({
        appId: z.string().describe('Daybreak app id from list_apps'),
        changes: z.array(PriceChangeSchema).min(1).max(10),
        goal: z.string().max(200).optional(),
      }),
      run: async ({ appId, changes, goal }) => {
        const app = (await deps.listApps()).find((a) => a.id === appId);
        if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
        const needs = (store: 'app_store' | 'google_play') =>
          changes.some((c) => c.stores.includes(store));
        const [catalog, playCatalog] = await Promise.all([
          needs('app_store') ? catalogFor(deps, appId) : Promise.resolve([]),
          needs('google_play') ? playCatalogFor(deps, appId) : Promise.resolve([]),
        ]);
        const plan = await deps.createPlan(
          buildPriceChangePlan({
            appId,
            appName: app.name,
            catalog,
            playCatalog,
            changes,
            ...(goal ? { goal } : {}),
          }),
        );
        const n = plan.steps.filter((s) => s.change !== 'unchanged').length;
        return deps.interactions.reviewPlan(
          plan,
          app.name,
          n ? `${n} price change${n === 1 ? '' : 's'} for new subscribers` : 'Prices already match',
        );
      },
    }),
  ];
}
