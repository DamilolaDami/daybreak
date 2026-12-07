import type {
  App,
  BuildActions,
  Catalog,
  ListingChanges,
  Plan,
  PlayCatalog,
  Readiness,
  Release,
  Review,
  ReviewReplies,
  SubscriptionSetup,
} from '@daybreak/contracts';
import {
  buildBuildPlan,
  buildListingPlan,
  buildReleasePlan,
  buildAnalyticsPlan,
  buildReplyPlan,
  buildSubscriptionPlan,
} from '@daybreak/agent';
import { appError } from '@daybreak/core';
import {
  findAnalyticsRequest,
  readBetaGroups,
  readBuilds,
  readCatalog,
  readListing,
  readNextVersion,
  readReadiness,
  readReleaseState,
  type AppListing,
} from '@daybreak/connector-app-store-connect';
import { readPlayCatalog } from '@daybreak/connector-google-play';
import { ascClientFor, playClientFor, type CredentialDb } from './credentials';
import { iosRepoChecks } from './repo-checks';

export interface StoreSetupDeps {
  listApps(): Promise<App[]>;
  credentialDb: CredentialDb;
  createPlan(plan: Plan): Promise<Plan>;
  /** Synced reviews by Daybreak id (worker read). */
  reviewsByIds(ids: string[]): Promise<Review[]>;
}

export async function appFor(deps: StoreSetupDeps, appId: string) {
  const app = (await deps.listApps()).find((a) => a.id === appId);
  if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
  if (!app.ascCredentialId || !app.ascAppId) {
    throw appError('INVALID_INPUT', `${app.name} isn't connected to App Store Connect yet.`);
  }
  return app as App & { ascCredentialId: string; ascAppId: string };
}

/** Live subscription catalog for an app (read-only). */
export async function catalogFor(deps: StoreSetupDeps, appId: string): Promise<Catalog> {
  const app = await appFor(deps, appId);
  const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
  return readCatalog(http, app.ascAppId);
}

/** The live App Store listing for an app (read-only). */
export async function listingFor(deps: StoreSetupDeps, appId: string): Promise<AppListing> {
  const app = await appFor(deps, appId);
  const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
  return readListing(http, app.ascAppId);
}

/** Recent builds, TestFlight groups and the version being prepared (read-only). */
export async function buildsFor(deps: StoreSetupDeps, appId: string) {
  const app = await appFor(deps, appId);
  const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
  const [builds, groups, nextVersion] = await Promise.all([
    readBuilds(http, app.ascAppId),
    readBetaGroups(http, app.ascAppId),
    readNextVersion(http, app.ascAppId),
  ]);
  return { builds, groups, nextVersion };
}

/** Read builds now and save the actions for one build as a draft plan. */
export async function draftBuildPlan(
  deps: StoreSetupDeps,
  appId: string,
  actions: BuildActions,
  goal?: string,
): Promise<{ plan: Plan; app: App }> {
  const app = await appFor(deps, appId);
  const { builds, groups, nextVersion } = await buildsFor(deps, appId);
  const build = builds.find((b) => b.id === actions.buildId);
  if (!build)
    throw appError('NOT_FOUND', 'That build isn’t among the recent builds. Call get_builds.');
  const plan = buildBuildPlan({
    appId,
    appName: app.name,
    build,
    groups,
    nextVersion,
    actions,
    ...(goal ? { goal } : {}),
  });
  return { plan: await deps.createPlan(plan), app };
}

/** Read the listing now and save the edits as a draft plan (one step per field). */
export async function draftListingPlan(
  deps: StoreSetupDeps,
  appId: string,
  version: 'live' | 'next',
  changes: ListingChanges,
  goal?: string,
): Promise<{ plan: Plan; app: App }> {
  const app = await appFor(deps, appId);
  const listing = await listingFor(deps, appId);
  const plan = buildListingPlan({
    appId,
    appName: app.name,
    listing,
    version,
    changes,
    ...(goal ? { goal } : {}),
  });
  return { plan: await deps.createPlan(plan), app };
}

/** Live Google Play subscriptions for an app (read-only). */
export async function playCatalogFor(deps: StoreSetupDeps, appId: string): Promise<PlayCatalog> {
  const app = (await deps.listApps()).find((a) => a.id === appId);
  if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
  if (!app.playCredentialId || !app.packageName) {
    throw appError('INVALID_INPUT', `${app.name} isn't connected to Google Play yet.`);
  }
  const client = await playClientFor(deps.credentialDb, app.playCredentialId);
  return readPlayCatalog(client, app.packageName);
}

/** Diff a proposal against each store's live catalog and save it as a draft plan. */
export async function draftSubscriptionPlan(
  deps: StoreSetupDeps,
  appId: string,
  setup: SubscriptionSetup,
  goal?: string,
): Promise<{ plan: Plan; app: App }> {
  const app = (await deps.listApps()).find((a) => a.id === appId);
  if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
  const [catalog, playCatalog] = await Promise.all([
    setup.stores.includes('app_store') ? catalogFor(deps, appId) : Promise.resolve([]),
    setup.stores.includes('google_play') ? playCatalogFor(deps, appId) : Promise.resolve([]),
  ]);
  const plan = buildSubscriptionPlan({
    appId,
    appName: app.name,
    setup,
    catalog,
    playCatalog,
    ...(goal ? { goal } : {}),
  });
  return { plan: await deps.createPlan(plan), app };
}

/** Apple's readiness of the version being prepared, plus what the code folder shows. */
export async function fullReadiness(
  http: Awaited<ReturnType<typeof ascClientFor>>,
  app: App & { ascAppId: string },
  locale?: string,
): Promise<Readiness> {
  const [store, repo] = await Promise.all([
    readReadiness(http, app.ascAppId, locale),
    app.repoPath ? iosRepoChecks(app.repoPath) : Promise.resolve([]),
  ]);
  const checks = [...store.checks, ...repo];
  return { ...store, checks, ready: store.ready && checks.every((c) => c.status !== 'missing') };
}

/** What Apple still needs before the version being prepared can go to review. */
export async function readinessFor(deps: StoreSetupDeps, appId: string): Promise<Readiness> {
  const app = await appFor(deps, appId);
  return fullReadiness(await ascClientFor(deps.credentialDb, app.ascCredentialId), app);
}

/** Read the version now and save everything up to (optionally) submission as one draft plan. */
export async function draftReleasePlan(
  deps: StoreSetupDeps,
  appId: string,
  release: Release,
  goal?: string,
): Promise<{ plan: Plan; app: App }> {
  const app = await appFor(deps, appId);
  const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
  const [state, readiness, builds] = await Promise.all([
    readReleaseState(http, app.ascAppId, release.versionString, release.locale),
    fullReadiness(http, app, release.locale),
    release.buildId ? readBuilds(http, app.ascAppId, 50) : Promise.resolve([]),
  ]);
  const plan = buildReleasePlan({
    appId,
    appName: app.name,
    release,
    state,
    build: builds.find((b) => b.id === release.buildId) ?? null,
    readiness: readiness.version?.versionString === release.versionString ? readiness : null,
    ...(goal ? { goal } : {}),
  });
  return { plan: await deps.createPlan(plan), app };
}

/**
 * The release plan for a build Apple just finished processing: attach it to
 * its version (created if needed), nothing submitted. Returns null when the
 * plan would change nothing (the build is already attached).
 */
export async function draftReleaseForBuild(
  deps: StoreSetupDeps,
  appId: string,
  build: { id: string; version: string },
): Promise<Plan | null> {
  const app = await appFor(deps, appId);
  const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
  const release: Release = {
    versionString: build.version,
    buildId: build.id,
    locale: 'en-US',
    submit: false,
  };
  const [state, builds] = await Promise.all([
    readReleaseState(http, app.ascAppId, release.versionString, release.locale),
    readBuilds(http, app.ascAppId, 20),
  ]);
  const plan = buildReleasePlan({
    appId,
    appName: app.name,
    release,
    state,
    build: builds.find((b) => b.id === build.id) ?? null,
    readiness: null,
    goal: `Get build ${build.version} ready to submit`,
  });
  if (plan.steps.every((s) => s.change === 'unchanged')) return null;
  return deps.createPlan(plan);
}

/** Replies to synced reviews of one app, as a draft plan. Works for either store. */
export async function draftReplyPlan(
  deps: StoreSetupDeps,
  appId: string,
  replies: ReviewReplies,
  goal?: string,
): Promise<{ plan: Plan; app: App }> {
  const app = (await deps.listApps()).find((a) => a.id === appId);
  if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
  const reviews = await deps.reviewsByIds(replies.map((r) => r.reviewId));
  const plan = buildReplyPlan({
    appId,
    appName: app.name,
    packageName: app.packageName,
    reviews,
    replies,
    ...(goal ? { goal } : {}),
  });
  return { plan: await deps.createPlan(plan), app };
}

/** Check Apple now and draft the one-step plan that turns analytics reports on. */
export async function draftAnalyticsPlan(deps: StoreSetupDeps, appId: string): Promise<Plan> {
  const app = await appFor(deps, appId);
  const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
  const existing = await findAnalyticsRequest(http, app.ascAppId);
  // Nothing to approve: say so instead of saving a plan that does nothing.
  if (existing && !existing.stopped)
    throw appError(
      'INVALID_INPUT',
      `Analytics is already on for ${app.name}. Apple’s first reports arrive within 1–2 days.`,
    );
  return deps.createPlan(
    buildAnalyticsPlan({
      appId,
      appName: app.name,
      ascAppId: app.ascAppId,
      alreadyOn: false,
    }),
  );
}
