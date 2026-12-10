import { ActivitySnapshotSchema, ActivityCheckSchema } from './activity';
import { memoryContract } from './memory';
import { testCommandContract } from './test-command';
import { appCommandContract } from './app-command';
import { scheduledPromptContract } from './scheduled-prompts';
import { releaseBuildContract } from './release-build';
import { AppStoreChangesSchema, AppStoreSettingsSchema } from './app-store-settings';
import { UpdateStatusSchema } from './updates';
import {
  CrashListSchema,
  CrashOverviewSchema,
  SentryConnectInputSchema,
  SentryLinkSchema,
  SentryProjectSchema,
} from './crashes';
import {
  ReleaseCandidateSchema,
  ReleaseCandidatesInputSchema,
  ReleaseImpactInputSchema,
  ReleaseImpactSchema,
} from './release-impact';
import { z } from 'zod';
import {
  ReviewCategorySchema,
  ReviewPreferencesSchema,
  ReviewWorkSchema,
  ReviewProcessingSchema,
} from './reviews';
import { ChatPartSchema } from './chat-parts';
import { BriefRulesPatchSchema, BriefRulesSchema, DailyBriefSchema } from './brief';
import {
  PlayReportsBucketSchema,
  RevenueCatKeyInputSchema,
  SalesStoreSchema,
  SalesOverviewSchema,
  SalesSummarySchema,
  SubscriptionMetricsSchema,
  VendorNumberSchema,
} from './sales';
import { AskUserRequestSchema, AskUserResponseSchema } from './interaction';
import { AppliedChangeSchema, WeeklyRecapSchema } from './store-status';
import { UiNavigateSchema } from './events';
import { GrantedFoldersViewSchema } from './folders';
import { ScreenshotOrderSchema, ScreenshotsViewSchema, StagedShotSchema } from './screenshots';
import {
  AsoImpactSchema,
  AsoPopularitySchema,
  AsoInsightsSchema,
  AsoOverviewSchema,
  AsoFunnelSchema,
  AsoKeywordsSchema,
  KeywordSchema,
  StorefrontSchema,
} from './aso';
import { AsoMarketsSchema } from './markets';
import {
  AppSchema,
  BetaGroupSchema,
  BuildActionsSchema,
  BuildSchema,
  CatalogSchema,
  CredentialSummarySchema,
  NextVersionSchema,
  ReviewRepliesSchema,
  ReleaseSchema,
  AppSettingsPatchSchema,
  SettingsViewSchema,
  ReadinessSchema,
  ListingChangesSchema,
  ListingSchema,
  PlanSchema,
  PlanSummarySchema,
  ReviewSchema,
  ReviewStatusSchema,
  StoreSchema,
} from './entities';

export const SyncStateSchema = z.object({
  appId: z.string().uuid(),
  syncing: z.boolean(),
  lastSyncAt: z.number().nullable(),
  added: z.number().int(),
  updated: z.number().int(),
  errors: z.array(z.object({ store: StoreSchema, code: z.string(), message: z.string() })),
});
export type SyncState = z.infer<typeof SyncStateSchema>;

export const TodaySchema = z.object({
  hasApps: z.boolean(),
  /** At least one review synced; until then Today shows the sample. */
  hasData: z.boolean(),
  newLast24h: z.number().int(),
  newPrev24h: z.number().int(),
  avgRating30d: z.number().nullable(),
  avgRatingPrev30d: z.number().nullable(),
  dailyCounts: z.array(z.number()),
  dailyAvgRating: z.array(z.number().nullable()),
  latest: z.array(ReviewSchema),
  waiting: z.array(
    z.object({
      appId: z.string(),
      appName: z.string(),
      count: z.number().int(),
      lowRated: z.number().int(),
    }),
  ),
});
export type Today = z.infer<typeof TodaySchema>;

export const AscAppSchema = z.object({
  id: z.string(),
  name: z.string(),
  bundleId: z.string(),
  sku: z.string().nullable(),
});
export type AscApp = z.infer<typeof AscAppSchema>;

const Id = z.string().min(1).max(100);

export const ChatThreadSchema = z.object({
  id: z.string().min(1).max(64),
  engine: z.enum(['claude', 'codex']),
  sessionId: z.string().max(200).nullable(),
  title: z.string().max(200),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type ChatThread = z.infer<typeof ChatThreadSchema>;

/**
 * One saved chat message. `parts` are the renderer's own message parts
 * (text, tool rows, cards), stored as written and only read back by it.
 */
export const ChatMessageSchema = z.object({
  id: z.string().min(1).max(64),
  role: z.enum(['user', 'assistant']),
  engine: z.enum(['claude', 'codex']),
  parts: z.array(ChatPartSchema).max(200),
});

export const AgentEngineSchema = z.enum(['claude', 'codex']);
export type AgentEngine = z.infer<typeof AgentEngineSchema>;

export const AgentEngineStatusSchema = z.object({
  engine: AgentEngineSchema,
  installed: z.boolean(),
  version: z.string().nullable(),
  /** Which binary is used (the newest installed copy). */
  path: z.string().nullable(),
  signedIn: z.boolean().nullable(),
  billing: z.enum(['subscription', 'api', 'unknown']),
  loginCommand: z.string(),
});
export type AgentEngineStatus = z.infer<typeof AgentEngineStatusSchema>;

/**
 * Every renderer → main call, declared once. Main validates `input` with Zod
 * at the trust boundary; the renderer gets `Output<C>` fully typed.
 * Adding a call: AGENTS.md §4 "Adding an IPC call".
 */
export const contract = {
  'activity.snapshot': { input: z.object({}), output: ActivitySnapshotSchema },
  'activity.retry': {
    input: z.object({ jobId: z.string().uuid() }),
    output: z.object({ jobId: z.string().uuid() }),
  },
  'activity.check': { input: ActivityCheckSchema, output: z.object({ jobId: z.string().uuid() }) },
  'updates.check': {
    input: z.object({ force: z.boolean().default(false) }),
    output: UpdateStatusSchema,
  },
  'updates.download': { input: z.object({}), output: z.object({ opened: z.literal(true) }) },
  'updates.install': { input: z.object({}), output: z.object({ restarting: z.literal(true) }) },
  'app.info': {
    input: z.object({}),
    output: z.object({
      version: z.string(),
      platform: z.string(),
      dbPath: z.string(),
      workerReady: z.boolean(),
      loginItemSupported: z.boolean().default(false),
    }),
  },
  /** The latest written morning brief (writes one if there's none yet). */
  'brief.daily': {
    input: z.object({}),
    output: DailyBriefSchema,
  },
  /** Write a fresh brief now (no notification). */
  /** Draft replies for the current brief's review tasks now (they become plans to approve). */
  'brief.prepareDrafts': { input: z.object({}), output: z.object({ queued: z.boolean() }) },
  'brief.refresh': {
    input: z.object({}),
    output: DailyBriefSchema,
  },
  /** From the menu bar popover: close it and show the main window, on a screen if given. */
  'menubar.openMain': {
    input: z.object({ navigate: UiNavigateSchema.optional() }),
    output: z.object({ ok: z.literal(true) }),
  },
  /** Close the menu bar popover (Escape). */
  'menubar.hide': { input: z.object({}), output: z.object({ ok: z.literal(true) }) },
  /** App Store impressions, product page views and Get taps, from Apple's analytics reports. */
  'aso.funnel': {
    input: z.object({
      appId: z.string().uuid(),
      days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
    }),
    output: AsoFunnelSchema,
  },
  /** Tracked keywords with today's App Store search rank and the top results. */
  'aso.keywords': { input: z.object({ appId: z.string().uuid() }), output: AsoKeywordsSchema },
  /** Save which keywords to track (and in which storefront), then check them. */
  'aso.setKeywords': {
    input: z.object({
      appId: z.string().uuid(),
      country: StorefrontSchema,
      keywords: z.array(KeywordSchema).max(25),
    }),
    output: AsoKeywordsSchema,
  },
  /** Fetch analytics reports and check keyword ranks now. */
  'aso.sync': {
    input: z.object({ appId: z.string().uuid() }),
    output: z.object({ queued: z.boolean() }),
  },
  /** Every app's funnel and keyword movement at a glance (the sidebar Search & ASO view). */
  'aso.overview': { input: z.object({}), output: AsoOverviewSchema },
  /** Apple's search popularity for terms in one storefront, when Apple Ads is connected. */
  'aso.popularity': {
    input: z.object({ country: StorefrontSchema, terms: z.array(KeywordSchema).max(100) }),
    output: AsoPopularitySchema,
  },
  /** Each recent listing or release change with the funnel and ranks before vs after it. */
  'aso.impact': { input: z.object({ appId: z.string().uuid() }), output: AsoImpactSchema },
  /** Listing audit, keyword ideas and Product Page Optimization tests for one app. */
  'aso.insights': { input: z.object({ appId: z.string().uuid() }), output: AsoInsightsSchema },
  /** Traffic by App Store country, and which ones see a page that isn't in their language. */
  'aso.markets': { input: z.object({ appId: z.string().uuid() }), output: AsoMarketsSchema },
  /** Draft a plan that turns on App Store analytics reports (needs an Admin key). */
  'aso.enable': { input: z.object({ appId: z.string().uuid() }), output: PlanSchema },
  /** Editable app information, category choices and age-rating questionnaire answers. */
  'store.appInfo': {
    input: z.object({ appId: z.string().uuid() }),
    output: AppStoreSettingsSchema,
  },
  'appInfo.propose': {
    input: z.object({ appId: z.string().uuid(), changes: AppStoreChangesSchema }),
    output: PlanSchema,
  },
  /** Screenshot sets of the version being prepared (or the live one), for one locale. */
  'screenshots.list': {
    input: z.object({
      appId: z.string().uuid(),
      which: z.enum(['next', 'live']).default('next'),
      locale: z.string().max(10).optional(),
    }),
    output: ScreenshotsViewSchema,
  },
  /** Pick image files with a native dialog; main checks and stages them. */
  'screenshots.pick': {
    input: z.object({}),
    output: z.object({ files: z.array(StagedShotSchema), skipped: z.array(z.string()) }),
  },
  /** Draft a plan that makes one set look like `order` (uploads, deletes, reorder). */
  'screenshots.propose': {
    input: z.object({
      appId: z.string().uuid(),
      locale: z.string().min(2).max(10),
      displayType: z.string().regex(/^[A-Z0-9_]+$/),
      order: ScreenshotOrderSchema,
    }),
    output: PlanSchema,
  },
  /** The latest weekly recap; null until the first Friday (or a manual one). */
  'recap.latest': { input: z.object({}), output: WeeklyRecapSchema.nullable() },
  /** Write this week's recap now (no notification). */
  'recap.refresh': { input: z.object({}), output: WeeklyRecapSchema },
  /** Store changes the user applied to one app, newest first (chart markers, undo). */
  'changes.list': {
    input: z.object({ appId: z.string().uuid(), days: z.number().int().min(1).max(366) }),
    output: z.array(AppliedChangeSchema),
  },
  /** Draft a plan that puts an applied listing edit back. Nothing changes until it's approved. */
  'plans.revert': { input: z.object({ planId: z.string().uuid() }), output: PlanSchema },
  'brief.rules': {
    input: z.object({}),
    output: BriefRulesSchema,
  },
  'brief.setRules': {
    input: BriefRulesPatchSchema,
    output: BriefRulesSchema,
  },
  /** One app's daily sales and downloads from synced Apple reports (read-only). */
  'sales.summary': {
    input: z.object({
      appId: z.string().uuid(),
      days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
      store: SalesStoreSchema.default('app_store'),
    }),
    output: SalesSummarySchema,
  },
  /** The latest published day across every app, for Today. */
  'release.impact': { input: ReleaseImpactInputSchema, output: ReleaseImpactSchema },
  /** Versions first seen in synced reviews, newest first: likely releases to compare. */
  'release.candidates': {
    input: ReleaseCandidatesInputSchema,
    output: z.array(ReleaseCandidateSchema).max(12),
  },
  'sales.overview': {
    input: z.object({}),
    output: SalesOverviewSchema,
  },
  /** Fetch any missing sales reports now (one app's key, or every key). */
  'sales.sync': {
    input: z.object({ appId: z.string().uuid().optional() }),
    output: z.object({ queued: z.number().int() }),
  },
  /** App-wide preferences plus this month's model spend. */
  'settings.get': {
    input: z.object({}),
    output: SettingsViewSchema,
  },
  'settings.update': {
    input: AppSettingsPatchSchema,
    output: SettingsViewSchema,
  },
  /** Keeps the native window (vibrancy, traffic lights) in step with the UI theme. */
  'app.copyText': {
    input: z.object({ text: z.string().max(100_000) }),
    output: z.object({ ok: z.literal(true) }),
  },
  'app.setTheme': {
    input: z.object({ theme: z.enum(['system', 'light', 'dark']) }),
    output: z.object({ ok: z.literal(true) }),
  },
  'apps.list': {
    input: z.object({}),
    output: z.array(AppSchema),
  },
  'apps.remove': {
    input: z.object({ appId: Id, confirmed: z.literal(true) }),
    output: z.object({ removed: z.literal(true) }),
  },
  /** Link, change or (with null) unlink an existing app's code folder. Must be in a git repo. */
  'apps.setRepo': {
    input: z.object({
      appId: Id,
      repoPath: z.string().trim().min(1).max(1024).nullable(),
    }),
    output: AppSchema,
  },
  'apps.create': {
    input: z.object({
      name: z.string().trim().min(1).max(100),
      bundleId: z.string().trim().min(1).nullable().default(null),
      packageName: z.string().trim().min(1).nullable().default(null),
      ascAppId: z.string().trim().min(1).nullable().default(null),
      ascCredentialId: Id.nullable().default(null),
      playCredentialId: Id.nullable().default(null),
      repoPath: z.string().trim().min(1).max(1024).nullable().default(null),
    }),
    output: AppSchema,
  },

  // ── Store credentials ────────────────────────────────────────────────
  // Secret files are picked and read by main; the renderer only ever holds a
  // short-lived staging id and gets non-secret summaries back.
  'credentials.list': {
    input: z.object({}),
    output: z.array(CredentialSummarySchema),
  },
  /**
   * Verify a RevenueCat secret key with RevenueCat, then encrypt it in main.
   * The key only ever travels renderer → main, once; it's never returned.
   */
  'credentials.connectRevenueCat': {
    input: z.object({ secretKey: RevenueCatKeyInputSchema }),
    output: z.object({ credential: CredentialSummarySchema, linkedApps: z.number().int() }),
  },
  /**
   * Verify a Sentry auth token (lists organizations and projects), then encrypt
   * it in main. Same rules as RevenueCat: renderer → main once, never returned.
   */
  'credentials.connectSentry': {
    input: SentryConnectInputSchema,
    output: z.object({ credential: CredentialSummarySchema, projects: z.number().int() }),
  },
  /** Every Sentry project the saved tokens can see, for linking apps (read-only). */
  'sentry.projects': {
    input: z.object({}),
    output: z.array(SentryProjectSchema).max(500),
  },
  /** Link an app to a Sentry project (or unlink it), then sync its crashes. */
  'sentry.link': { input: SentryLinkSchema, output: z.object({ queued: z.number().int() }) },
  /** Synced crash issues for one app, spiking and new first. */
  'crashes.list': { input: z.object({ appId: z.string().uuid() }), output: CrashListSchema },
  /** Unresolved crashes across every app, most urgent first. */
  'crashes.all': { input: z.object({}), output: CrashOverviewSchema },
  /** Queue a crash sync (one app, or every linked app). */
  'crashes.sync': {
    input: z.object({ appId: z.string().uuid().optional() }),
    output: z.object({ queued: z.number().int() }),
  },
  /** Subscription health from RevenueCat for the project an app belongs to (read-only). */
  'metrics.subscriptions': {
    input: z.object({ appId: z.string().uuid() }),
    output: SubscriptionMetricsSchema,
  },
  /** Save (or clear) the Play reports bucket on a Google Play key, then fetch installs. */
  'credentials.setPlayReports': {
    input: z.object({
      credentialId: z.string().min(1),
      bucket: PlayReportsBucketSchema.nullable(),
    }),
    output: CredentialSummarySchema,
  },
  /** Save (or clear) the Apple vendor number on an App Store key, then fetch sales. */
  'credentials.setVendorNumber': {
    input: z.object({
      credentialId: z.string().min(1),
      vendorNumber: VendorNumberSchema.nullable(),
    }),
    output: CredentialSummarySchema,
  },
  /** Opens a native file dialog in main. Null when the user cancels. */
  'credentials.pickFile': {
    input: z.object({ kind: z.enum(['asc_p8', 'play_json', 'apple_ads_pem']) }),
    output: z
      .object({
        stagingId: z.string(),
        fileName: z.string(),
        keyId: z.string().nullable(),
        clientEmail: z.string().nullable(),
      })
      .nullable(),
  },
  /** Verify an App Store Connect key by listing apps, then save it. */
  'credentials.connectAsc': {
    input: z.object({
      issuerId: z.string().trim().max(64),
      keyId: z.string().trim().max(20),
      stagingId: Id,
    }),
    output: z.object({ credential: CredentialSummarySchema, apps: z.array(AscAppSchema) }),
  },
  'credentials.ascApps': {
    input: z.object({ credentialId: Id }),
    output: z.object({ apps: z.array(AscAppSchema) }),
  },
  /** Verify an Apple Ads API key by listing its ad accounts, then save it (ADR 0027). */
  'credentials.connectAppleAds': {
    input: z.object({
      clientId: z.string().trim().max(80),
      teamId: z.string().trim().max(80),
      keyId: z.string().trim().max(40),
      stagingId: Id,
    }),
    output: z.object({ credential: CredentialSummarySchema, account: z.string() }),
  },
  /** Verify a Play service account can reach this package, then save it. */
  'credentials.connectPlay': {
    input: z.object({ stagingId: Id, packageName: z.string().trim().max(200) }),
    output: z.object({ credential: CredentialSummarySchema }),
  },
  'credentials.checkPlay': {
    input: z.object({ credentialId: Id, packageName: z.string().trim().max(200) }),
    output: z.object({ ok: z.literal(true) }),
  },
  /** Folders the user let the agent read (ADR 0028). */
  'folders.list': {
    input: z.object({}),
    output: GrantedFoldersViewSchema,
  },
  /** Main opens the folder dialog and checks the choice; no path is sent from here. */
  'folders.grant': {
    input: z.object({}),
    output: GrantedFoldersViewSchema.extend({ added: z.string().nullable() }),
  },
  'folders.revoke': {
    input: z.object({ path: z.string().min(1).max(1024) }),
    output: GrantedFoldersViewSchema,
  },
  /** Native folder picker for linking a repo. Null when cancelled. */
  'dialog.pickFolder': {
    input: z.object({}),
    output: z.object({ path: z.string().nullable() }),
  },
  'reviews.list': {
    input: z.object({
      /** Omit for the inbox across every app. */
      appId: z.string().uuid().optional(),
      status: ReviewStatusSchema.optional(),
      category: ReviewCategorySchema.optional(),
      store: StoreSchema.optional(),
      minRating: z.number().int().min(1).max(5).optional(),
      maxRating: z.number().int().min(1).max(5).optional(),
      search: z.string().trim().max(200).optional(),
      cursor: z.string().nullable().default(null),
    }),
    output: z.object({ items: z.array(ReviewSchema), nextCursor: z.string().nullable() }),
  },
  'reviews.detail': {
    input: z.object({ reviewId: z.string().uuid() }),
    output: z.object({ review: ReviewSchema, work: ReviewWorkSchema }),
  },
  'reviews.preferences': { input: z.object({}), output: ReviewPreferencesSchema },
  'reviews.setPreferences': { input: ReviewPreferencesSchema, output: ReviewPreferencesSchema },
  'reviews.analyze': {
    input: z.object({ appId: z.string().uuid().optional() }),
    output: z.object({ queued: z.number().int() }),
  },
  'reviews.processing': { input: z.object({}), output: ReviewProcessingSchema },
  'reviews.draft': { input: z.object({ reviewId: z.string().uuid() }), output: ReviewWorkSchema },
  'reviews.saveDraft': {
    input: z.object({
      reviewId: z.string().uuid(),
      sourceKey: z.string().max(30000),
      expectedVersion: z.number().int().nonnegative(),
      body: z.string().trim().min(1).max(5970),
    }),
    output: ReviewWorkSchema,
  },
  'reviews.prepareReply': {
    input: z.object({ reviewId: z.string().uuid(), expectedVersion: z.number().int().positive() }),
    output: PlanSchema,
  },
  'reviews.ignore': {
    input: z.object({ reviewId: z.string().uuid(), ignored: z.boolean() }),
    output: z.object({ ok: z.literal(true) }),
  },
  /** Queue a review sync now, for one app or all of them. */
  'reviews.sync': {
    input: z.object({ appId: z.string().uuid().optional() }),
    output: z.object({ queued: z.number().int() }),
  },
  'reviews.syncState': {
    input: z.object({}),
    output: z.array(SyncStateSchema),
  },
  // ── Plans (plan, then apply) ───────────────────────────────────────
  'plans.list': {
    input: z.object({ appId: z.string().uuid().optional() }),
    output: z.array(PlanSummarySchema),
  },
  'plans.get': {
    input: z.object({ planId: z.string().uuid() }),
    output: PlanSchema,
  },
  /** Untick steps on a draft: they are marked skipped and not applied. */
  /** After a failure: skip one failed step, then retry applies the rest. */
  'plans.skipFailed': {
    input: z.object({ planId: z.string().uuid(), stepId: z.string().uuid() }),
    output: PlanSchema,
  },
  'plans.setSkipped': {
    input: z.object({ planId: z.string().uuid(), stepIds: z.array(z.string().uuid()).max(200) }),
    output: PlanSchema,
  },
  /**
   * The human gate: draft → approved, then the worker applies it. Every
   * destructive step must be listed in `confirmDestructive` (second confirm).
   */
  'plans.approve': {
    input: z.object({
      planId: z.string().uuid(),
      confirmDestructive: z.array(z.string().uuid()).max(200).default([]),
    }),
    output: PlanSchema,
  },
  /** Re-run a partial or failed plan; finished steps are skipped. */
  'plans.retry': {
    input: z.object({ planId: z.string().uuid() }),
    output: PlanSchema,
  },
  'plans.discard': {
    input: z.object({ planId: z.string().uuid() }),
    output: PlanSchema,
  },

  // ── Store setup ──────────────────────────────────────────────────────
  /** The live App Store listing: icon, texts, category, screenshots (read-only). */
  'store.listing': {
    input: z.object({ appId: z.string().uuid() }),
    output: ListingSchema,
  },
  /**
   * Turn listing edits into a draft plan (before → after per field). Nothing
   * changes in App Store Connect until the plan is approved.
   */
  'listing.propose': {
    input: z.object({
      appId: z.string().uuid(),
      version: z.enum(['live', 'next']),
      changes: ListingChangesSchema,
      goal: z.string().max(200).optional(),
    }),
    output: PlanSchema,
  },
  // ── Agent chats (persisted) ─────────────────────────────────────────
  'chat.list': {
    input: z.object({}),
    output: z.array(ChatThreadSchema),
  },
  'chat.get': {
    input: z.object({ threadId: z.string().min(1).max(64) }),
    output: z.object({ thread: ChatThreadSchema, messages: z.array(ChatMessageSchema) }).nullable(),
  },
  'chat.save': {
    input: z.object({
      thread: ChatThreadSchema.omit({ createdAt: true, updatedAt: true }),
      messages: z.array(ChatMessageSchema).max(500),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  'chat.delete': {
    input: z.object({ threadId: z.string().min(1).max(64) }),
    output: z.object({ ok: z.literal(true) }),
  },

  /** Recent builds, TestFlight groups and the version being prepared (read-only). */
  'store.builds': {
    input: z.object({ appId: z.string().uuid() }),
    output: z.object({
      builds: z.array(BuildSchema),
      groups: z.array(BetaGroupSchema),
      nextVersion: NextVersionSchema,
    }),
  },
  /** Draft a plan for one build: attach, compliance, groups, What to Test, beta review. */
  'builds.propose': {
    input: z.object({
      appId: z.string().uuid(),
      actions: BuildActionsSchema,
      goal: z.string().max(200).optional(),
    }),
    output: PlanSchema,
  },

  /** Draft replies to reviews of one app as a plan; posted only after approval. */
  'replies.propose': {
    input: z.object({
      appId: z.string().uuid(),
      replies: ReviewRepliesSchema,
      goal: z.string().max(200).optional(),
    }),
    output: PlanSchema,
  },

  /** What Apple still needs before the version being prepared can go to review (read-only). */
  'release.readiness': {
    input: z.object({ appId: z.string().uuid() }),
    output: ReadinessSchema,
  },
  /** One plan from creating a version to submitting it for App Review. */
  'release.propose': {
    input: z.object({
      appId: z.string().uuid(),
      release: ReleaseSchema,
      goal: z.string().max(200).optional(),
    }),
    output: PlanSchema,
  },

  /** Rating count, average and 1–5 star histogram from synced reviews. */
  'reviews.stats': {
    input: z.object({ appId: z.string().uuid() }),
    output: z.object({
      count: z.number().int(),
      average: z.number().nullable(),
      histogram: z.array(z.number().int()).length(5),
    }),
  },
  /** Current subscription catalog in App Store Connect (read-only). */
  'store.catalog': {
    input: z.object({ appId: z.string().uuid() }),
    output: z.object({ groups: CatalogSchema }),
  },

  /** Everything the Today page shows. */
  'brief.today': {
    input: z.object({}),
    output: TodaySchema,
  },

  /** Which local agent CLIs are installed and signed in. Read-only probe. */
  'agent.status': {
    input: z.object({}),
    output: z.object({ engines: z.array(AgentEngineStatusSchema) }),
  },
  'agent.answer': { input: AskUserResponseSchema, output: z.object({ ok: z.literal(true) }) },
  'agent.questions': {
    input: z.object({}),
    output: z.object({ turnId: z.string().nullable(), questions: z.array(AskUserRequestSchema) }),
  },
  'agent.cancel': {
    input: z.object({ turnId: z.string().min(1).max(64) }),
    output: z.object({ ok: z.literal(true) }),
  },
  /** One chat turn; store writes still require the separate approval engine. */
  'agent.send': {
    input: z.object({
      engine: AgentEngineSchema,
      /** Chosen by the renderer so streamed events can find their message. */
      turnId: z.string().min(1).max(64),
      message: z.string().trim().min(1).max(8_000),
      sessionId: z.string().max(200).nullable().default(null),
      context: z
        .object({
          view: z.string().max(40),
          appName: z.string().max(100).nullable(),
          appId: z.string().uuid().nullable().optional(),
          tab: z.string().max(20).optional(),
        })
        .optional(),
    }),
    output: z.object({
      text: z.string(),
      sessionId: z.string().nullable(),
      usage: z.object({ inputTokens: z.number(), outputTokens: z.number() }),
      durationMs: z.number(),
    }),
  },
  ...memoryContract,
  ...testCommandContract,
  ...appCommandContract,
  ...scheduledPromptContract,
  ...releaseBuildContract,
} as const;

export type Contract = typeof contract;
export type Channel = keyof Contract;
export type Input<C extends Channel> = z.input<Contract[C]['input']>;
export type ParsedInput<C extends Channel> = z.output<Contract[C]['input']>;
export type Output<C extends Channel> = z.output<Contract[C]['output']>;
export const channels = Object.keys(contract) as Channel[];
