import { z } from 'zod';
import { buildOffersPlan, defineTool } from '@daybreak/agent';
import {
  OfferCodeDraftSchema,
  ProductPageTestDraftSchema,
  WinBackDraftSchema,
  type App,
  type Plan,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { readExperiments, readOffers } from '@daybreak/connector-app-store-connect';
import type { AgentInteractions } from './agent-interactions';
import { ascClientFor, type CredentialDb } from './credentials';

export interface OfferToolDeps {
  listApps(): Promise<App[]>;
  credentialDb: CredentialDb;
  createPlan(plan: Plan): Promise<Plan>;
  interactions: AgentInteractions;
  now?: () => number;
}

const appId = z.string().describe('Daybreak app id from list_apps');
const productIds = z.array(z.string().min(1).max(100)).min(1).max(10);

async function connect(deps: OfferToolDeps, id: string) {
  const app = (await deps.listApps()).find((a) => a.id === id);
  if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
  if (!app.ascCredentialId || !app.ascAppId)
    throw appError('INVALID_INPUT', `${app.name} isn’t connected to App Store Connect.`);
  const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
  return { app, http, ascAppId: app.ascAppId };
}

/** Promo and win-back offers and product page tests, proposed as one plan (ADR 0024). */
export function buildOfferTools(deps: OfferToolDeps) {
  return [
    defineTool({
      name: 'get_offers',
      title: 'Reading your subscription offers',
      description:
        'The offer codes (with how many codes exist) and win-back offers of App Store subscriptions, by product id. Use it before propose_offers so you don’t repeat a name or offer id. Read-only.',
      readOnly: true,
      input: z.object({ appId, productIds }),
      run: async ({ appId: id, productIds: ids }) => {
        const { http, ascAppId } = await connect(deps, id);
        const out: Record<string, Awaited<ReturnType<typeof readOffers>>> = {};
        for (const p of ids) out[p] = await readOffers(http, ascAppId, p);
        return out;
      },
    }),
    defineTool({
      name: 'propose_offers',
      title: 'Drafting offers',
      description:
        'Draft App Store subscription offers and product page tests as one plan. offerCodes: promo offers redeemed with a custom code (optionally plus one-time codes the user downloads in App Store Connect) for new, current or lapsed subscribers. winBacks: offers the App Store shows to subscribers who lapsed, by how long they paid and how long ago they left. tests: a Product Page Optimization test with up to 3 treatments (optionally an alternate icon already in the build); it is created but not started, so the user adds screenshots and starts it. Paid offers take one US price; Apple sets equal prices in every other territory. Free trials and pay-up-front offers have one period. Existing names and offer ids are left alone. Nothing changes until the user approves.',
      readOnly: false,
      input: z.object({
        appId,
        offerCodes: z.array(OfferCodeDraftSchema).max(10).default([]),
        winBacks: z.array(WinBackDraftSchema).max(10).default([]),
        tests: z.array(ProductPageTestDraftSchema).max(3).default([]),
        goal: z.string().max(200).optional(),
      }),
      run: async ({ appId: id, offerCodes, winBacks, tests, goal }) => {
        const { app, http, ascAppId } = await connect(deps, id);
        const products = [...new Set([...offerCodes, ...winBacks].map((o) => o.productId))];
        const existing = {
          offerCodes: {} as Record<string, string[]>,
          winBackIds: {} as Record<string, string[]>,
          tests: tests.length ? (await readExperiments(http, ascAppId)).map((e) => e.name) : [],
        };
        for (const p of products) {
          const o = await readOffers(http, ascAppId, p);
          existing.offerCodes[p] = o.offerCodes.map((c) => c.name);
          existing.winBackIds[p] = o.winBackOffers.map((w) => w.offerId);
        }
        const plan = await deps.createPlan(
          buildOffersPlan({
            appId: id,
            appName: app.name,
            today: new Date(deps.now?.() ?? Date.now()).toISOString().slice(0, 10),
            existing,
            offerCodes,
            winBacks,
            tests,
            ...(goal ? { goal } : {}),
          }),
        );
        const n = plan.steps.filter((s) => s.change !== 'unchanged').length;
        return deps.interactions.reviewPlan(
          plan,
          app.name,
          `${n} change${n === 1 ? '' : 's'} to offers and tests to review`,
        );
      },
    }),
  ];
}
