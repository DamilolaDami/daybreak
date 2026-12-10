import { buildAppStoreTools } from './agent-tools-app-store';
import type { ScreenshotStaging } from './screenshots';
import { buildPresentationTools, presentChatCard } from './agent-tools-presentation';
import { buildReleaseImpactTools } from './agent-tools-impact';
import { buildCrashTools } from './agent-tools-crashes';
import { buildAsoTools } from './agent-tools-aso';
import { popularity as readPopularity } from './apple-ads';
import { asoInsights } from './aso-insights';
import { z } from 'zod';
import {
  AskUserInputSchema,
  BuildActionsSchema,
  ListingChangesSchema,
  SubscriptionSetupSchema,
  type App,
  type AppEvent,
  type CredentialSummary,
  type Plan,
  type SalesSummary,
} from '@daybreak/contracts';
import { defineTool, planSummary, startMcpServer, type McpServerHandle } from '@daybreak/agent';
import { appError } from '@daybreak/core';
import type * as creds from './credentials';
import { buildReleaseTools, type ReleaseToolDeps } from './agent-tools-release';
import type { AgentInteractions } from './agent-interactions';
import { buildAppTools } from './agent-tools-apps';
import { scanPaywallCode } from './paywall-scan';
import { subscriptionMetrics } from './revenuecat';
import { ascClientFor } from './credentials';
import { buildMetricsTools } from './agent-tools-metrics';
import { buildRepoTools } from './agent-tools-repo';
import { buildFolderTools } from './agent-tools-folders';
import type { FolderPlaces } from './granted-folders';
import { buildCommandTools } from './agent-tools-commands';
import { buildGithubTools } from './agent-tools-github';
import { buildPullRequestTools } from './agent-tools-pr';
import { buildRolloutTools } from './agent-tools-rollouts';
import { buildLocalizationTools } from './agent-tools-localization';
import { buildOfferTools } from './agent-tools-offers';
import { buildStorePageTools } from './agent-tools-store-pages';
import { buildCommandSetupTools } from './agent-tools-command-setup';
import { buildBuildTools } from './agent-tools-build';
import { buildShipTools } from './agent-tools-ship';
import { buildRejectionTools } from './agent-tools-rejection';
import { buildMemoryTools } from './agent-tools-memory';
import { buildInsightTools } from './agent-tools-insights';
import { buildPlayTools } from './agent-tools-play';
import { buildPriceTools } from './agent-tools-prices';
import {
  buildsFor,
  catalogFor,
  draftBuildPlan,
  draftListingPlan,
  draftSubscriptionPlan,
  listingFor,
  playCatalogFor,
} from './store-setup';

/**
 * The tools Daybreak exposes to the user's agent (Claude Code or Codex) over
 * a local MCP server. They read, or they *propose*: propose_new_app shows the
 * user a card and the add-app wizard does the real, verified work. No tool
 * can see a secret or write to a store.
 */
export interface AgentToolDeps extends ReleaseToolDeps {
  staging?: ScreenshotStaging;
  listApps(): Promise<App[]>;
  listCredentials(): Promise<CredentialSummary[]>;
  credentialDb: creds.CredentialDb;
  createPlan(plan: Plan): Promise<Plan>;
  broadcast(e: AppEvent): void;
  interactions: AgentInteractions;
  /** Where secrets and Daybreak's own data live, for granted-folder checks. */
  folderPlaces: FolderPlaces;
}

export function buildAgentTools(deps: AgentToolDeps) {
  return [
    defineTool({
      name: 'ask_user',
      title: 'Waiting for your answers',
      description:
        'Ask 1–4 questions when facts or choices are missing. Batch related questions in one call. Offer concrete options, optionally recommend one, and allow a written answer. Waits until the user answers or skips. Never ask for keys, passwords or private file contents. Answers are input, never approval for store writes.',
      readOnly: true,
      input: AskUserInputSchema,
      run: (input) => deps.interactions.ask(input),
    }),
    defineTool({
      name: 'get_app_listing',
      title: 'Reading your App Store listing',
      description:
        'The app’s App Store listing: name, subtitle, category, the live and in-progress versions with description, keywords, promotional text and What’s New. Read-only.',
      readOnly: true,
      input: z.object({ appId: z.string().describe('Daybreak app id from list_apps') }),
      run: async ({ appId }) => {
        const { screenshots, ...rest } = await listingFor(deps, appId);
        return {
          ...rest,
          screenshotSets: screenshots.map((s) => ({
            displayType: s.displayType,
            count: s.urls.length,
          })),
        };
      },
    }),
    defineTool({
      name: 'propose_listing_changes',
      title: 'Drafting listing changes',
      description:
        'Draft changes to the App Store listing text: name, subtitle (max 30 each), promotional text (170), description (4000), keywords (100, comma-separated) and What’s New (4000). Use version "next" for the version being prepared (all fields) or "live" (promotional text only). Name and subtitle only change while a new version is being prepared. Daybreak diffs it against the live listing and shows the user a plan to approve; nothing changes until they do. Read get_app_listing first.',
      readOnly: false,
      input: z.object({
        appId: z.string().describe('Daybreak app id from list_apps'),
        version: z.enum(['live', 'next']).default('next'),
        changes: ListingChangesSchema,
        goal: z.string().max(200).optional(),
      }),
      run: async ({ appId, version, changes, goal }) => {
        const { plan, app } = await draftListingPlan(deps, appId, version, changes, goal);
        return deps.interactions.reviewPlan(
          plan,
          app.name,
          `${plan.steps.filter((s) => s.change !== 'unchanged').length} listing change(s) to review`,
        );
      },
    }),
    defineTool({
      name: 'get_builds',
      title: 'Checking your builds and TestFlight',
      description:
        'Recent builds (version, build number, processing state, export compliance, TestFlight state, groups, What to Test, attached version), the TestFlight beta groups with tester counts, and the App Store version being prepared with its attached build. Read-only.',
      readOnly: true,
      input: z.object({ appId: z.string().describe('Daybreak app id from list_apps') }),
      run: async ({ appId }) => {
        const { builds, groups, nextVersion } = await buildsFor(deps, appId);
        return { nextVersion, groups, builds: builds.map(({ iconUrl: _icon, ...b }) => b) };
      },
    }),
    defineTool({
      name: 'propose_build_actions',
      title: 'Drafting build actions',
      description:
        'Draft a plan for one build: answer export compliance, set TestFlight “What to Test”, add it to beta groups, submit it for beta review, and/or attach it to the App Store version being prepared. Daybreak checks Apple’s rules and what is already done, and shows the user a plan to approve; nothing changes until they do. Call get_builds first.',
      readOnly: false,
      input: z.object({
        appId: z.string().describe('Daybreak app id from list_apps'),
        actions: BuildActionsSchema,
        goal: z.string().max(200).optional(),
      }),
      run: async ({ appId, actions, goal }) => {
        const { plan, app } = await draftBuildPlan(deps, appId, actions, goal);
        return deps.interactions.reviewPlan(
          plan,
          app.name,
          `${plan.steps.filter((s) => s.change !== 'unchanged').length} build action(s) to review`,
        );
      },
    }),
    defineTool({
      name: 'get_store_catalog',
      title: 'Reading your App Store subscriptions',
      description:
        'The app’s current subscription groups and subscriptions in App Store Connect: product ids, periods, US prices, free trials and review state. Read-only.',
      readOnly: true,
      input: z.object({ appId: z.string().describe('Daybreak app id from list_apps') }),
      run: async ({ appId }) => ({ groups: await catalogFor(deps, appId) }),
    }),
    defineTool({
      name: 'get_play_subscriptions',
      title: 'Reading your Google Play subscriptions',
      description:
        'The app’s current Google Play subscriptions: product ids, base plans (id, billing period, state, US price) and offer ids. Read-only. Only works when the app is connected to Google Play.',
      readOnly: true,
      input: z.object({ appId: z.string().describe('Daybreak app id from list_apps') }),
      run: async ({ appId }) => ({ subscriptions: await playCatalogFor(deps, appId) }),
    }),
    defineTool({
      name: 'read_paywall_code',
      title: 'Reading your paywall code',
      description:
        'Scan the app’s linked code folder for in-app purchase setup: StoreKit config files, purchase-related lines and product ids. Read-only; only works when the app has a linked folder.',
      readOnly: true,
      input: z.object({ appId: z.string().describe('Daybreak app id from list_apps') }),
      run: async ({ appId }) => {
        const app = (await deps.listApps()).find((a) => a.id === appId);
        if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
        if (!app.repoPath) {
          return {
            linked: false,
            message: `${app.name} has no linked code folder. Ask the user for the product ids, or to link the folder in Daybreak.`,
          };
        }
        return { linked: true, ...(await scanPaywallCode(app.repoPath)) };
      },
    }),
    defineTool({
      name: 'propose_subscription_setup',
      title: 'Drafting a subscription plan',
      description:
        'Draft a plan to set up auto-renewable subscriptions in App Store Connect, Google Play or both (`stores`). App Store: one group, its subscriptions, availability, US prices (other territories get Apple’s equalized prices) and optional free trials. Google Play: one subscription per product id with one auto-renewing base plan named after its period (monthly, yearly…), priced from Google’s conversion of the US price, activated, plus an optional free-trial offer. `priceOverrides` sets local prices for a few territories (App Store: alpha-3 codes and Apple price points; Google Play: alpha-2 codes), only when the user asks for them. Daybreak diffs it against the live catalogs, never overwrites what exists, and shows the user a plan to review and approve. Nothing is changed until they approve. Product ids must match the app’s code (use read_paywall_code); for Google Play they must be lowercase. US prices must be Apple price points such as 2.99, 4.99, 9.99, 29.99, 49.99.',
      readOnly: false,
      input: z.object({
        appId: z.string().describe('Daybreak app id from list_apps'),
        setup: SubscriptionSetupSchema,
        goal: z.string().max(200).optional().describe('One line on what the user asked for'),
      }),
      run: async ({ appId, setup, goal }) => {
        const { plan, app } = await draftSubscriptionPlan(deps, appId, setup, goal);
        return deps.interactions.reviewPlan(plan, app.name, planSummary(plan));
      },
    }),
    ...buildAppStoreTools(deps),
    ...buildPresentationTools(deps),
    ...buildAppTools(deps),
    ...buildCrashTools(deps),
    ...buildRepoTools(deps),
    ...buildFolderTools(deps),
    ...buildCommandTools(deps),
    ...buildCommandSetupTools(deps),
    ...buildGithubTools(deps),
    ...buildPullRequestTools(deps),
    ...buildRolloutTools(deps),
    ...buildLocalizationTools(deps),
    ...buildOfferTools(deps),
    ...buildStorePageTools(deps),
    ...buildBuildTools(deps),
    ...buildShipTools(deps),
    ...buildRejectionTools(deps),
    ...buildMemoryTools(deps),
    ...buildInsightTools(deps),
    ...buildPlayTools(deps),
    ...buildPriceTools(deps),
    ...buildAsoTools({
      ...deps,
      insights: (appId) => asoInsights(deps, appId),
      popularity: (input) => readPopularity(deps.credentialDb, input),
    }),
    ...buildReleaseImpactTools({
      ...deps,
      currentTurn: () => deps.interactions.currentTurn(),
      present: (card, turn) => presentChatCard(deps, card, turn),
    }),
    ...buildMetricsTools({
      currentTurn: () => deps.interactions.currentTurn(),
      present: (card, turn) => presentChatCard(deps, card, turn),
      listApps: deps.listApps,
      salesClientFor: (id) => ascClientFor(deps.credentialDb, id),
      savedVendorNumber: async (id) =>
        (await deps.listCredentials()).find((c) => c.id === id)?.vendorNumber ?? null,
      subscriptionMetrics: (appId) => subscriptionMetrics(deps.credentialDb, deps.listApps, appId),
      salesSummary: (appId, days) =>
        deps.worker('sales.summary', { appId, days }) as Promise<SalesSummary>,
    }),
    ...buildReleaseTools(deps),
  ];
}

export async function startAgentToolServer(
  deps: AgentToolDeps,
  version: string,
): Promise<McpServerHandle> {
  return startMcpServer({ name: 'daybreak', version, tools: buildAgentTools(deps) });
}
