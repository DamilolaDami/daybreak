import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

// Rules (docs/spec.md "Data model"): timestamps are UTC epoch ms, money is
// integer micros + currency, synced rows keep raw_json, secrets never live here.

const now = sql`(unixepoch('subsec') * 1000)`;

export const apps = sqliteTable('apps', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  iconPath: text('icon_path'),
  repoPath: text('repo_path'),
  bundleId: text('bundle_id'),
  packageName: text('package_name'),
  ascAppId: text('asc_app_id'),
  /** Which saved App Store Connect key / Play service account reaches this app. */
  ascCredentialId: text('asc_credential_id').references(() => credentials.id, {
    onDelete: 'set null',
  }),
  playCredentialId: text('play_credential_id').references(() => credentials.id, {
    onDelete: 'set null',
  }),
  createdAt: integer('created_at').notNull().default(now),
});

export const credentials = sqliteTable('credentials', {
  id: text('id').primaryKey(),
  kind: text('kind', {
    enum: ['asc', 'play', 'sentry', 'revenuecat', 'github', 'llm', 'apple_ads'],
  }).notNull(),
  label: text('label').notNull(),
  secretRef: text('secret_ref').notNull(),
  last4: text('last4').notNull(),
  detail: text('detail').notNull().default(''),
  fingerprint: text('fingerprint').notNull().default(''),
  metaJson: text('meta_json', { mode: 'json' }),
  addedAt: integer('added_at').notNull().default(now),
});

export const reviews = sqliteTable(
  'reviews',
  {
    id: text('id').primaryKey(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    store: text('store', { enum: ['app_store', 'google_play'] }).notNull(),
    storeReviewId: text('store_review_id').notNull(),
    rating: integer('rating').notNull(),
    title: text('title'),
    body: text('body').notNull(),
    locale: text('locale'),
    territory: text('territory'),
    appVersion: text('app_version'),
    author: text('author'),
    createdAt: integer('created_at').notNull(),
    /** Reviewer's last edit; a newer value re-syncs the row. */
    updatedAt: integer('updated_at').notNull().default(0),
    status: text('status', { enum: ['new', 'drafted', 'replied', 'ignored'] })
      .notNull()
      .default('new'),
    cluster: text('cluster'),
    sentiment: text('sentiment'),
    rawJson: text('raw_json', { mode: 'json' }),
    syncedAt: integer('synced_at').notNull().default(now),
  },
  (t) => [
    uniqueIndex('reviews_store_review_uq').on(t.store, t.storeReviewId),
    index('reviews_app_created_idx').on(t.appId, t.createdAt),
  ],
);

/** Replies posted to reviews. Kept as tone examples for future drafts. */
export const reviewReplies = sqliteTable('review_replies', {
  id: text('id').primaryKey(),
  reviewId: text('review_id')
    .notNull()
    .references(() => reviews.id, { onDelete: 'cascade' }),
  draftBody: text('draft_body').notNull(),
  finalBody: text('final_body').notNull(),
  postedAt: integer('posted_at'),
  model: text('model'),
  approvedBy: text('approved_by'),
});

export const plans = sqliteTable('plans', {
  id: text('id').primaryKey(),
  appId: text('app_id')
    .notNull()
    .references(() => apps.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  title: text('title').notNull().default(''),
  status: text('status', {
    enum: ['draft', 'approved', 'running', 'succeeded', 'partial', 'failed', 'discarded'],
  })
    .notNull()
    .default('draft'),
  goal: text('goal').notNull(),
  createdAt: integer('created_at').notNull().default(now),
  approvedAt: integer('approved_at'),
  /** Step ids of destructive steps the user confirmed a second time. */
  confirmedJson: text('confirmed_json', { mode: 'json' }).$type<string[]>(),
});

export const planSteps = sqliteTable(
  'plan_steps',
  {
    /** Doubles as the idempotency key sent to the store. */
    id: text('id').primaryKey(),
    planId: text('plan_id')
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    ordinal: integer('ordinal').notNull(),
    kind: text('kind').notNull(),
    destructive: integer('destructive', { mode: 'boolean' }).notNull().default(false),
    title: text('title').notNull().default(''),
    detail: text('detail').notNull().default(''),
    change: text('change', { enum: ['create', 'update', 'unchanged'] })
      .notNull()
      .default('create'),
    groupLabel: text('group_label').notNull().default(''),
    inputJson: text('input_json', { mode: 'json' }).notNull(),
    status: text('status', { enum: ['pending', 'running', 'done', 'failed', 'skipped'] })
      .notNull()
      .default('pending'),
    resultJson: text('result_json', { mode: 'json' }),
    errorJson: text('error_json', { mode: 'json' }),
  },
  (t) => [uniqueIndex('plan_steps_ordinal_uq').on(t.planId, t.ordinal)],
);

/** Append-only. Never updated, never deleted except by "Delete all data". */
export const auditLog = sqliteTable('audit_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  at: integer('at').notNull().default(now),
  actor: text('actor', { enum: ['user', 'agent', 'system'] }).notNull(),
  action: text('action').notNull(),
  target: text('target').notNull(),
  payloadJson: text('payload_json', { mode: 'json' }),
  resultJson: text('result_json', { mode: 'json' }),
});

export const jobs = sqliteTable(
  'jobs',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    payloadJson: text('payload_json', { mode: 'json' }),
    status: text('status', { enum: ['queued', 'running', 'done', 'dead'] })
      .notNull()
      .default('queued'),
    priority: integer('priority').notNull().default(100),
    runAt: integer('run_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    /** Jobs with the same key are never queued twice (e.g. one sync per app). */
    dedupeKey: text('dedupe_key'),
    leasedBy: text('leased_by'),
    leaseUntil: integer('lease_until'),
    lastError: text('last_error'),
    createdAt: integer('created_at'),
    startedAt: integer('started_at'),
    finishedAt: integer('finished_at'),
    lastErrorCode: text('last_error_code'),
  },
  (t) => [
    index('jobs_ready_idx').on(t.status, t.priority, t.runAt),
    index('jobs_dedupe_idx').on(t.dedupeKey, t.status),
  ],
);

export const llmUsage = sqliteTable('llm_usage', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  at: integer('at').notNull().default(now),
  task: text('task').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  billing: text('billing', { enum: ['api', 'subscription', 'local'] }).notNull(),
  inputTokens: integer('input_tokens').notNull(),
  outputTokens: integer('output_tokens').notNull(),
  costMicros: integer('cost_micros').notNull().default(0),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json', { mode: 'json' }).notNull(),
});

/** Agent chat threads. Each keeps the CLI session id so follow-ups resume it. */
export const chatThreads = sqliteTable('chat_threads', {
  id: text('id').primaryKey(),
  engine: text('engine', { enum: ['claude', 'codex'] }).notNull(),
  sessionId: text('session_id'),
  title: text('title').notNull().default(''),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const chatMessages = sqliteTable(
  'chat_messages',
  {
    id: text('id').primaryKey(),
    threadId: text('thread_id')
      .notNull()
      .references(() => chatThreads.id, { onDelete: 'cascade' }),
    ordinal: integer('ordinal').notNull(),
    role: text('role', { enum: ['user', 'assistant'] }).notNull(),
    engine: text('engine', { enum: ['claude', 'codex'] }).notNull(),
    partsJson: text('parts_json', { mode: 'json' }).notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('chat_messages_thread_idx').on(t.threadId, t.ordinal)],
);

/** Local analysis/drafts are versioned against the review text; plans remain separate. */
export const reviewWork = sqliteTable('review_work', {
  reviewId: text('review_id')
    .primaryKey()
    .references(() => reviews.id, { onDelete: 'cascade' }),
  sourceKey: text('source_key').notNull(),
  analysisJson: text('analysis_json', { mode: 'json' }),
  draftBody: text('draft_body'),
  draftVersion: integer('draft_version').notNull().default(0),
  draftModel: text('draft_model'),
  planId: text('plan_id').references(() => plans.id),
});

/**
 * One app's numbers for one day, from Apple's vendor-wide SALES/SUMMARY
 * report. Only this app's validated summary is kept (raw_json), never the
 * vendor-wide TSV, which includes other apps.
 */
export const salesDays = sqliteTable(
  'sales_days',
  {
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    /** Which store's report this came from; the two are never mixed. */
    store: text('store', { enum: ['app_store', 'google_play'] })
      .notNull()
      .default('app_store'),
    /** Report date, YYYY-MM-DD (the store's reporting day). */
    date: text('date').notNull(),
    status: text('status', { enum: ['available', 'unavailable'] }).notNull(),
    /** SalesMetrics for this app, or null when Apple had no report. */
    rawJson: text('raw_json', { mode: 'json' }),
    fetchedAt: integer('fetched_at').notNull().default(now),
  },
  (t) => [uniqueIndex('sales_days_app_store_date').on(t.appId, t.store, t.date)],
);

/** Crash issues synced from Sentry, one row per issue per app. */
export const crashIssues = sqliteTable(
  'crash_issues',
  {
    id: text('id').primaryKey(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    source: text('source', { enum: ['sentry'] }).notNull(),
    externalId: text('external_id').notNull(),
    shortId: text('short_id').notNull(),
    title: text('title').notNull(),
    culprit: text('culprit'),
    level: text('level').notNull(),
    permalink: text('permalink'),
    firstSeen: integer('first_seen').notNull(),
    lastSeen: integer('last_seen').notNull(),
    events24h: integer('events_24h').notNull(),
    median7d: integer('median_7d').notNull(),
    /** Events per day, oldest first. */
    dailyJson: text('daily_json', { mode: 'json' }).$type<number[]>().notNull(),
    users: integer('users').notNull(),
    release: text('release'),
    status: text('status', { enum: ['unresolved', 'resolved', 'ignored'] }).notNull(),
    signal: text('signal', { enum: ['spike', 'new', 'regressed', 'steady'] }).notNull(),
    rawJson: text('raw_json', { mode: 'json' }),
    syncedAt: integer('synced_at').notNull().default(now),
  },
  (t) => [uniqueIndex('crash_issues_app_source_external').on(t.appId, t.source, t.externalId)],
);

/**
 * App Store discovery funnel per app, day and traffic source, from Apple's
 * "App Store Discovery and Engagement" analytics report.
 */
export const storeFunnelDays = sqliteTable(
  'store_funnel_days',
  {
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    /** YYYY-MM-DD, Apple's reporting day. */
    date: text('date').notNull(),
    /** Apple's Source Type, e.g. "App Store search". */
    source: text('source').notNull(),
    impressions: integer('impressions').notNull(),
    pageViews: integer('page_views').notNull(),
    /** Taps on Get (first downloads and redownloads started from the page). */
    gets: integer('gets').notNull(),
    /** The summed report rows this came from. */
    rawJson: text('raw_json', { mode: 'json' }),
    fetchedAt: integer('fetched_at').notNull().default(now),
  },
  (t) => [uniqueIndex('store_funnel_days_app_date_source').on(t.appId, t.date, t.source)],
);

/**
 * The same funnel per app, day and App Store territory (Apple's Territory
 * column), for "which countries see you, and in what language".
 */
export const storeTerritoryDays = sqliteTable(
  'store_territory_days',
  {
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    /** Apple's Territory value, usually a two-letter code such as "DE". */
    territory: text('territory').notNull(),
    impressions: integer('impressions').notNull(),
    pageViews: integer('page_views').notNull(),
    gets: integer('gets').notNull(),
    rawJson: text('raw_json', { mode: 'json' }),
    fetchedAt: integer('fetched_at').notNull().default(now),
  },
  (t) => [uniqueIndex('store_territory_days_app_date_territory').on(t.appId, t.date, t.territory)],
);

/** Where an app ranks in App Store search for a tracked keyword, once a day. */
export const keywordRanks = sqliteTable(
  'keyword_ranks',
  {
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    keyword: text('keyword').notNull(),
    /** Storefront, ISO 3166 alpha-2 lowercase, e.g. "us". */
    country: text('country').notNull(),
    date: text('date').notNull(),
    /** 1-based position; null when the app isn't in the top 200. */
    rank: integer('rank'),
    /** The top results (id, name, rating, ratings count) as Apple returned them. */
    rawJson: text('raw_json', { mode: 'json' }),
    fetchedAt: integer('fetched_at').notNull().default(now),
  },
  (t) => [
    uniqueIndex('keyword_ranks_app_kw_country_date').on(t.appId, t.keyword, t.country, t.date),
  ],
);

/**
 * Notes the agent reads at the start of every chat: written by the user, or
 * proposed by the agent and saved only when the user confirms (ADR 0019).
 * app_id null means the note applies to every app.
 */
export const agentMemory = sqliteTable(
  'agent_memory',
  {
    id: text('id').primaryKey(),
    appId: text('app_id').references(() => apps.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    source: text('source', { enum: ['user', 'agent'] }).notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('agent_memory_app_idx').on(t.appId)],
);

/**
 * The command the user chose to run an app's tests in a fix branch (ADR
 * 0020). Set only in Settings; agents can read it but never change it.
 */
/** Commands the agent may run for an app (ADR 0022); changed by the user or an approved plan (ADR 0025). */
export const appCommands = sqliteTable(
  'app_commands',
  {
    id: text('id').primaryKey(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    argvJson: text('argv_json', { mode: 'json' }).notNull(),
    cwd: text('cwd').notNull().default(''),
    timeoutMinutes: integer('timeout_minutes').notNull().default(10),
    mode: text('mode').notNull(),
    /** Variables the user set for this command (ADR 0025). */
    envJson: text('env_json', { mode: 'json' }).notNull().default({}),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('app_commands_app_idx').on(t.appId)],
);

export const appTestCommands = sqliteTable('app_test_commands', {
  appId: text('app_id')
    .primaryKey()
    .references(() => apps.id, { onDelete: 'cascade' }),
  argvJson: text('argv_json', { mode: 'json' }).notNull(),
  cwd: text('cwd').notNull().default(''),
  timeoutMinutes: integer('timeout_minutes').notNull().default(10),
  updatedAt: integer('updated_at').notNull(),
});
