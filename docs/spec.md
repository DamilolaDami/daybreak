# Indie App Ops Agent — Electron Project Spec

Nov 28, 2026 · @FlutterDami

## Overview

**Daybreak** (working name) is an Electron desktop agent that gives indie mobile developers a two-minute morning brief across all their apps and sets up their App Store and Google Play listings and subscriptions for them. Users bring their own model keys (BYOK) and, optionally, their own always-on server (BYOS), so the product costs almost nothing to run.

**Who it is for**

- Solo and small-team developers shipping 1 to 20 iOS and Android apps.
- People who live in Flutter, SwiftUI or React Native, and who dread App Store Connect and Play Console.
- First user: you. Build it for your own apps before selling it.

**Core pillars**

1. **Brief.** Reviews, crashes, revenue and store status from every app, triaged into a short list of what to do today.
2. **Act.** Drafted review replies, fix branches for crashes, release notes. Nothing is posted without approval.
3. **Set up.** An agent that reads your codebase and creates subscriptions, prices, offers, localizations and listings in both stores.
4. **Own it.** Keys in the OS keychain, data in a local SQLite file, optional runner on your own server. No vendor backend sits in the data path.

**Product principles**

- **Plan, then apply.** Every write to a store or repo is shown as a diff-style plan first. The user approves, then it runs.
- **Local-first.** The app works fully offline from cached data. The network is for syncing, not for rendering.
- **Provider-neutral.** Anthropic, OpenAI, Google, OpenRouter and local models (Ollama, LM Studio) behind one interface.
- **Boring, typed core.** Integrations and AI are plugins around a small, well-tested domain layer.

**Non-goals for v1**

- Not a general coding agent. It opens fix branches; it does not replace your editor.
- No team or multi-user accounts.
- No hosted cloud service run by us.
- No web or mobile client yet (a phone companion is a later phase).

## Features

The MVP is the morning brief plus review replies; store setup lands in phase 2 because it writes to production stores and needs the plan/apply engine to be solid first.

| Feature | What it does | Phase |
| --- | --- | --- |
| Workspace + apps | Add apps by bundle ID / package name, link repo path, link store credentials | MVP |
| Review inbox | Pull App Store and Play reviews, dedupe, translate, cluster into bug / request / praise / spam | MVP |
| Reply drafts | LLM drafts a reply per review in your tone; approve, edit or skip; posts via API | MVP |
| Morning brief | Scheduled digest: new reviews, rating change, crashes, revenue delta, store status, "top 3 today" | MVP |
| Metrics | Downloads, proceeds, trials, conversions, MRR (App Store sales reports, Play reports, RevenueCat) | MVP |
| Notifications | Native OS notification when the brief is ready or a crash spikes; menu-bar / tray badge | MVP |
| Crash triage | Sentry (and Crashlytics via BigQuery export): new and spiking issues, grouped, linked to release | Phase 2 |
| Fix branch | Agent reads stack trace + repo, proposes a patch on a new git branch, never pushes without approval | Phase 2 |
| Subscription setup | Read paywall code, propose groups, tiers, prices, trials, intro offers; create in both stores | Phase 2 |
| Price localization | Apply price points per territory using store equalization, with manual overrides | Phase 2 |
| Listing editor | Name, subtitle, description, keywords, promo text, What's New for every locale; diff before push | Phase 2 |
| Metadata translation | Translate listings and subscription names into chosen locales, with character-limit checks | Phase 2 |
| Release notes | Generate What's New from git commits since the last tag | Phase 2 |
| Pre-submission check | Lint metadata, missing screenshots, privacy strings, subscription review screenshot, age rating | Phase 3 |
| Screenshot manager | Upload and order screenshots per device size and locale | Phase 3 |
| ASO assistant | Keyword suggestions, competitor listing comparison, rating trend | Phase 3 |
| BYOS runner | Daemon on user's server fetches overnight and runs scheduled jobs | Phase 3 |
| Phone companion | Flutter app to read the brief and approve plans from your phone | Phase 4 |

**Useful extras we had not discussed**

- **Command palette** (Cmd/Ctrl+K) for every action: "reply to all 5-star reviews", "show crashes for v2.3".
- **Audit log** of every write the agent made to a store or repo, with who approved it and the exact payload. Essential when something goes wrong.
- **Dry-run mode** per workspace: the agent plans but cannot apply. Good for first-time users.
- **Reply templates and tone profile**: a few example replies the user writes once, used as few-shot context.
- **Cost meter**: tokens and estimated spend per feature, per day, with a monthly cap that pauses the agent.
- **Export**: brief as Markdown or PDF, reviews as CSV.
- **Snooze and mute rules**: ignore reviews under 10 words, mute a crash signature, hide an app for a week.
- **Store status watcher**: alerts when a build changes state (Waiting for Review, In Review, Rejected, Ready for Sale).

## Architecture

The app runs as four Electron processes with one rule: the renderer only draws, and all I/O happens in main or the worker.

&#91;embedded content: process model · 4 Electron processes, 4 external systems\]

Outbound calls to stores, data sources, model providers and the daemon all leave from the main process or the worker, never from the UI.

| Process | Responsibility | Must never |
| --- | --- | --- |
| Main | App lifecycle, windows, tray, menus, auto-update, IPC routing, secret access | Run long jobs or block on network calls |
| Preload | Expose a minimal typed `window.daybreak` API | Expose `ipcRenderer` or Node APIs directly |
| Renderer | UI, local view state, query cache | Import Node, Electron or secrets |
| Worker (`utilityProcess`) | Scheduler, syncs, LLM calls, plan execution, report parsing | Touch windows or UI |

**Layers inside main and the worker**

1. **Contracts:** Zod schemas for everything that crosses a boundary.
2. **Core (domain):** entities, use cases and ports. Pure TypeScript, no I/O, fully unit-tested.
3. **Adapters:** connectors, repositories, LLM registry, secret store. Implement the ports.
4. **Composition root:** `main/services` and `worker/index.ts` wire adapters into use cases.

**Example flow: replying to a review**

1. The 7:00 brief job in the worker syncs reviews into SQLite and emits `reviews.synced`.
2. Main forwards the event to the renderer, which invalidates the review queries.
3. The user clicks *Draft replies*; the renderer calls `reviews.draftReplies` over IPC.
4. Main enqueues a job; the worker calls the user's model and saves drafts.
5. The user edits and approves; the worker posts via the store connector and writes the audit log.

## Tech stack

Everything is TypeScript in strict mode, so the main process, renderer, daemon and shared packages share one set of types and schemas.

| Layer | Choice | Why |
| --- | --- | --- |
| Shell | Electron + electron-vite | Fast HMR for main, preload and renderer; one config |
| Language | TypeScript (strict, `noUncheckedIndexedAccess`) | Catches most bugs before runtime |
| Monorepo | pnpm workspaces + Turborepo | Clear package boundaries, cached builds |
| UI | React + Tailwind + shadcn/ui (Radix) | Accessible primitives you own and can restyle |
| Server state in UI | TanStack Query | Caching, invalidation and loading states over IPC |
| Local UI state | Zustand | Small, no boilerplate |
| Routing | TanStack Router (memory history) | Type-safe routes, no URL bar needed |
| IPC | Typed contract + Zod validation (own thin layer) | Every call is validated at the trust boundary |
| Database | SQLite via better-sqlite3 + Drizzle ORM | Synchronous, fast, typed queries, file-based migrations |
| Schemas | Zod | One source of truth for IPC, API responses, LLM tool inputs |
| LLM | Vercel AI SDK (`ai` + provider packages) | One API over Anthropic, OpenAI, Google, OpenRouter, Ollama; tool calling + streaming |
| HTTP | Native `fetch` + p-retry + Bottleneck | Retries with backoff, per-API rate limiting |
| Apple auth | `jose` (ES256 JWT) | Signs App Store Connect tokens from the .p8 key |
| Google auth | `google-auth-library` | Service-account tokens for the Play Developer API |
| Secrets | Electron `safeStorage` | OS keychain / DPAPI / libsecret encryption; `keytar` is archived |
| Git | `simple-git` | Branches and diffs for fix proposals |
| Logging | pino (JSON, rotating file) | Structured logs users can attach to bug reports |
| Errors | Sentry Electron SDK (opt-in) | Crash reports for your own app |
| Tests | Vitest, MSW, Playwright (Electron) | Unit, HTTP-mocked integration, end-to-end |
| Lint / format | ESLint (typescript-eslint, flat config) + Prettier | Plus import-boundary rules (see Quality) |
| Packaging | electron-builder + electron-updater | Signed DMG / NSIS / AppImage, auto-update from GitHub Releases |
| BYOS daemon | Node + Hono + same core packages | Reuses all domain and connector code |

**Deliberately avoided:** Redux (too much ceremony), Prisma (heavy native engine in Electron), Electron `remote` module (insecure), Node integration in the renderer (insecure).

## Project structure

The repo is split so that business logic never imports Electron: `core` and `connectors` run unchanged in the desktop app, the BYOS daemon and tests.

```
daybreak/
├─ apps/
│  ├─ desktop/                 # Electron app
│  │  ├─ src/main/             # main process: windows, tray, menus, IPC router, updater
│  │  │  ├─ ipc/               # one file per router (apps.ts, reviews.ts, plans.ts…)
│  │  │  ├─ windows/           # BrowserWindow factories + security defaults
│  │  │  ├─ services/          # wiring: builds core services with real adapters
│  │  │  └─ index.ts
│  │  ├─ src/preload/          # contextBridge: exposes typed `api` only
│  │  ├─ src/worker/           # utilityProcess: scheduler, sync jobs, agent runs
│  │  └─ src/renderer/         # React UI
│  │     ├─ features/          # brief/, reviews/, crashes/, store-setup/, settings/
│  │     ├─ components/ui/     # shadcn primitives
│  │     ├─ lib/ipc.ts         # typed client + TanStack Query hooks
│  │     └─ routes/
│  └─ daemon/                  # BYOS runner (Node + Hono), Dockerfile
├─ packages/
│  ├─ core/                    # domain: entities, use cases, ports (interfaces). No I/O.
│  ├─ db/                      # Drizzle schema, migrations, repositories
│  ├─ connectors/
│  │  ├─ app-store-connect/
│  │  ├─ google-play/
│  │  ├─ sentry/
│  │  ├─ revenuecat/
│  │  └─ github/
│  ├─ agent/                   # agent loop, tools, prompts, plan/apply engine
│  ├─ llm/                     # provider registry over the AI SDK, cost table
│  ├─ contracts/               # Zod schemas shared by IPC, daemon API and UI
│  ├─ secrets/                 # SecretStore port + safeStorage / file / env adapters
│  └─ config/                  # eslint, tsconfig, vitest presets
├─ e2e/                        # Playwright Electron tests
└─ .github/workflows/
```

**Dependency rules (enforced by lint)**

- `core` depends on nothing but `contracts` and Zod.
- `connectors`, `db`, `agent`, `llm` depend on `core` ports, never on each other directly.
- `apps/*` are the only places that wire concrete adapters together (composition root).
- The renderer imports only `contracts` and its own code. It never touches Node, the database or secrets.

## Core code patterns

Six patterns carry the whole codebase; get these right and features become small, repetitive additions.

### 1. One typed IPC contract

Every renderer-to-main call is declared once in `contracts`, validated with Zod in main, and fully typed in the UI.

```ts
// packages/contracts/src/ipc.ts
import { z } from 'zod';
import { ReviewSchema, PlanSchema, PlanRunSchema } from './entities';

export const contract = {
  'reviews.list': {
    input: z.object({
      appId: z.string().uuid(),
      status: z.enum(['new', 'drafted', 'replied', 'ignored']).optional(),
      cursor: z.string().nullable().default(null),
    }),
    output: z.object({ items: z.array(ReviewSchema), nextCursor: z.string().nullable() }),
  },
  'plans.get': { input: z.object({ planId: z.string().uuid() }), output: PlanSchema },
  'plans.apply': { input: z.object({ planId: z.string().uuid() }), output: PlanRunSchema },
} as const;

export type Contract = typeof contract;
export type Channel = keyof Contract;
export type Input<C extends Channel> = z.input<Contract[C]['input']>;
export type Output<C extends Channel> = z.output<Contract[C]['output']>;
export const channels = Object.keys(contract) as Channel[];
```

```ts
// apps/desktop/src/main/ipc/register.ts
import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { z } from 'zod';
import { contract, channels, type Channel, type Output } from '@daybreak/contracts';
import { toAppError, type Result } from '@daybreak/core';

type Handlers = {
  [C in Channel]: (input: z.output<(typeof contract)[C]['input']>) => Promise<Output<C>>;
};

export function registerIpc(handlers: Handlers, isTrusted: (e: IpcMainInvokeEvent) => boolean) {
  for (const channel of channels) {
    ipcMain.handle(channel, async (event, raw): Promise<Result<unknown>> => {
      if (!isTrusted(event)) return { ok: false, error: { code: 'FORBIDDEN', message: 'Untrusted sender' } };
      const parsed = contract[channel].input.safeParse(raw);
      if (!parsed.success) return { ok: false, error: { code: 'INVALID_INPUT', message: parsed.error.message } };
      try {
        const handler = handlers[channel] as (i: unknown) => Promise<unknown>;
        return { ok: true, data: await handler(parsed.data) };
      } catch (err) {
        return { ok: false, error: toAppError(err) };
      }
    });
  }
}
```

```ts
// apps/desktop/src/preload/index.ts  (sandboxed; exposes nothing else)
import { contextBridge, ipcRenderer } from 'electron';
import { channels, type Channel, type Input } from '@daybreak/contracts';

const allowed = new Set<string>(channels);

contextBridge.exposeInMainWorld('daybreak', {
  invoke: <C extends Channel>(channel: C, input: Input<C>) => {
    if (!allowed.has(channel)) throw new Error(`Unknown channel ${channel}`);
    return ipcRenderer.invoke(channel, input);
  },
  onEvent: (cb: (e: AppEvent) => void) => {
    const listener = (_: unknown, e: AppEvent) => cb(e);
    ipcRenderer.on('app:event', listener);
    return () => ipcRenderer.removeListener('app:event', listener);
  },
});
```

```ts
// apps/desktop/src/renderer/lib/ipc.ts
export async function call<C extends Channel>(channel: C, input: Input<C>): Promise<Output<C>> {
  const res: Result<Output<C>> = await window.daybreak.invoke(channel, input);
  if (!res.ok) throw new AppErrorClient(res.error);
  return res.data;
}

export const useReviews = (appId: string) =>
  useQuery({ queryKey: ['reviews.list', appId], queryFn: () => call('reviews.list', { appId }) });
```

### 2. Errors as typed values

Use one `AppError` shape everywhere, with stable codes the UI can switch on. Never leak raw API errors or stack traces to the renderer.

```ts
export type ErrorCode =
  | 'INVALID_INPUT' | 'FORBIDDEN' | 'NOT_FOUND' | 'RATE_LIMITED'
  | 'AUTH_EXPIRED' | 'STORE_REJECTED' | 'PROVIDER_ERROR' | 'BUDGET_EXCEEDED' | 'UNKNOWN';

export interface AppError { code: ErrorCode; message: string; retryable?: boolean; details?: unknown }
export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };
```

### 3. Ports and adapters for every integration

`core` defines interfaces; each connector package implements them. Use cases depend only on the interface, so they are tested with fakes.

```ts
// packages/core/src/ports/store.ts
export interface StoreConnector {
  readonly store: 'app_store' | 'google_play';
  listReviews(app: AppRef, opts: { since?: Date }): AsyncIterable<StoreReview>;
  replyToReview(app: AppRef, reviewId: string, body: string): Promise<void>;
  getCatalog(app: AppRef): Promise<SubscriptionCatalog>;
  apply(app: AppRef, change: StoreChange, opts: { idempotencyKey: string }): Promise<ChangeResult>;
}

export interface SecretStore {
  get(ref: SecretRef): Promise<string | null>;
  set(ref: SecretRef, value: string): Promise<void>;
  delete(ref: SecretRef): Promise<void>;
}
```

```ts
// packages/core/src/use-cases/sync-reviews.ts
export function makeSyncReviews(deps: { stores: StoreConnector[]; reviews: ReviewRepo; clock: Clock }) {
  return async function syncReviews(app: App): Promise<{ added: number }> {
    let added = 0;
    for (const store of deps.stores.filter((s) => app.hasStore(s.store))) {
      const since = await deps.reviews.latestTimestamp(app.id, store.store);
      for await (const r of store.listReviews(app.ref(store.store), { since })) {
        if (await deps.reviews.upsert(app.id, r)) added++;
      }
    }
    return { added };
  };
}
```

### 4. Provider-neutral models (BYOK)

The provider registry turns a stored config plus a keychain secret into an AI SDK model. Ollama, LM Studio and OpenRouter all expose OpenAI-compatible endpoints, so one adapter covers them.

```ts
// packages/llm/src/registry.ts
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import type { LanguageModel } from 'ai';

export type ModelConfig =
  | { provider: 'anthropic' | 'openai' | 'google'; model: string; keyRef: SecretRef }
  | { provider: 'openai-compatible'; model: string; baseURL: string; keyRef?: SecretRef };

export async function resolveModel(cfg: ModelConfig, secrets: SecretStore): Promise<LanguageModel> {
  const key = cfg.keyRef ? await secrets.get(cfg.keyRef) : null;
  switch (cfg.provider) {
    case 'anthropic': return createAnthropic({ apiKey: required(key) })(cfg.model);
    case 'openai': return createOpenAI({ apiKey: required(key) })(cfg.model);
    case 'google': return createGoogleGenerativeAI({ apiKey: required(key) })(cfg.model);
    case 'openai-compatible':
      return createOpenAI({ baseURL: cfg.baseURL, apiKey: key ?? 'local' })(cfg.model);
  }
}
```

Route work by task, not one global model: a cheap fast model for review clustering and translation, a strong model for store setup plans and crash fixes. Each task type has its own `ModelConfig` in settings.

### 5. Agents propose, the engine applies

Read tools run immediately. Write tools have no side effects: they only add a step to a draft `Plan`. The user reviews the plan, and a separate engine applies it.

```ts
// packages/agent/src/store-setup.ts  (AI SDK v5-style API; check current docs)
import { generateText, tool, stepCountIs } from 'ai';

export async function draftStoreSetupPlan(ctx: AgentContext): Promise<Plan> {
  const plan = PlanBuilder.start({ appId: ctx.app.id, kind: 'store-setup' });

  const tools = {
    readPaywallCode: tool({
      description: 'Return source files that reference in-app purchase product IDs.',
      inputSchema: z.object({}),
      execute: () => ctx.repo.findProductIdReferences(),
    }),
    getCurrentCatalog: tool({
      description: 'Current subscriptions in both stores.',
      inputSchema: z.object({}),
      execute: () => ctx.catalog.snapshot(ctx.app),
    }),
    proposeSubscription: tool({
      description: 'Propose creating or updating a subscription. Does NOT apply anything.',
      inputSchema: ProposedSubscriptionSchema,
      execute: async (input) => plan.add({ kind: 'subscription.upsert', input }),
    }),
  };

  await generateText({
    model: await ctx.models.for('store-setup'),
    system: prompts.storeSetup(ctx.app),
    prompt: ctx.userGoal,
    tools,
    stopWhen: stepCountIs(25),
    abortSignal: ctx.signal,
    onStepFinish: (step) => ctx.usage.record('store-setup', step.usage),
  });

  return plan.finalize(); // validated, diffed against current catalog, saved as 'draft'
}
```

```ts
// packages/agent/src/apply.ts
export async function applyPlan(planId: string, deps: ApplyDeps): Promise<PlanRun> {
  const plan = await deps.plans.get(planId);
  if (plan.status !== 'approved') throw appError('FORBIDDEN', 'Plan is not approved');

  for (const step of plan.steps) {
    if (step.status === 'done') continue; // resumable after a crash or quit
    await deps.plans.markStep(step.id, 'running');
    try {
      const result = await deps.executors[step.kind](step.input, { idempotencyKey: step.id });
      await deps.plans.markStep(step.id, 'done', result);
      await deps.audit.log({ planId, stepId: step.id, kind: step.kind, payload: step.input, result });
    } catch (err) {
      await deps.plans.markStep(step.id, 'failed', toAppError(err));
      return deps.plans.finishRun(planId, 'partial');
    }
  }
  return deps.plans.finishRun(planId, 'succeeded');
}
```

### 6. A durable job queue in SQLite

Syncs, briefs and agent runs are jobs in a table, picked up by the worker with a lease. Jobs survive restarts, can be retried, and the same code runs in the BYOS daemon.

```ts
// packages/db/src/jobs.ts
export function claimNextJob(db: DB, workerId: string, now = Date.now()): Job | null {
  return db.transaction(() => {
    const job = db.select().from(jobs)
      .where(and(eq(jobs.status, 'queued'), lte(jobs.runAt, now)))
      .orderBy(jobs.priority, jobs.runAt).limit(1).get();
    if (!job) return null;
    db.update(jobs)
      .set({ status: 'running', leasedBy: workerId, leaseUntil: now + 5 * 60_000, attempts: job.attempts + 1 })
      .where(eq(jobs.id, job.id)).run();
    return job;
  });
}
```

A failed job goes back to `queued` with exponential backoff (`runAt = now + 2^attempts minutes`, capped at 6 hours) until `maxAttempts`, then `dead`. Expired leases are reclaimed on startup.

## Data model

One SQLite file per user profile in the app's `userData` folder, opened in WAL mode, with Drizzle migrations applied on startup before any window opens. Secrets are never stored here, only references to them.

| Table | Key columns | Notes |
| --- | --- | --- |
| `apps` | id, name, icon\_path, repo\_path, bundle\_id, package\_name, asc\_app\_id | One row per product, both stores |
| `credentials` | id, kind (`asc`, `play`, `sentry`, `revenuecat`, `github`, `llm`), label, secret\_ref, meta\_json | `secret_ref` points into the keychain |
| `reviews` | id, app\_id, store, store\_review\_id, rating, title, body, locale, territory, app\_version, author, created\_at, status, cluster, sentiment | Unique on (store, store\_review\_id) |
| `review_replies` | id, review\_id, draft\_body, final\_body, posted\_at, model, approved\_by | Drafts kept for tone learning |
| `crash_issues` | id, app\_id, source, external\_id, title, culprit, first\_seen, last\_seen, events\_24h, users\_24h, release, status | Spike = events\_24h vs 7-day median |
| `metrics_daily` | app\_id, store, date, downloads, proceeds\_micros, currency, trials, conversions, active\_subs | Primary key (app\_id, store, date); money as integer micros |
| `catalog_snapshots` | id, app\_id, store, taken\_at, json | Raw store catalog, for diffing plans |
| `plans` | id, app\_id, kind, status (`draft`, `approved`, `running`, `succeeded`, `partial`, `failed`, `discarded`), goal, created\_at, approved\_at | One agent proposal |
| `plan_steps` | id, plan\_id, ordinal, kind, input\_json, status, result\_json, error\_json | Step id doubles as idempotency key |
| `audit_log` | id, at, actor, action, target, payload\_json, result\_json | Append-only, never updated |
| `briefs` | id, date, generated\_at, summary\_md, items\_json | One per day |
| `jobs` | id, type, payload\_json, status, priority, run\_at, attempts, max\_attempts, leased\_by, lease\_until, last\_error | Durable queue |
| `llm_usage` | id, at, task, provider, model, input\_tokens, output\_tokens, cost\_micros | Feeds the cost meter and budget cap |
| `settings` | key, value\_json | Typed with a Zod schema on read |

**Rules**

- All timestamps are UTC epoch milliseconds; format only in the UI.
- All money is integer micros plus a currency code; never floats.
- Store raw API payloads (`raw_json`) on synced rows so you can re-derive fields after a bug without re-fetching.
- Migrations are forward-only and tested against a copy of a real database in CI. Back up the file before each migration.
- Full-text search on reviews with an SQLite FTS5 virtual table.

## Store integrations

Both stores let you automate reviews, metadata and the full subscription catalog by API, but the app record itself must still be created once on each store's website.

### App Store Connect API

- **Auth:** an API key (.p8, key ID, issuer ID) with the App Manager role or higher. Sign a short-lived ES256 JWT (audience `appstoreconnect-v1`, at most 20 minutes) with `jose`. Cache it and refresh a minute early.
- **Reviews:** list customer reviews per app, post and update responses.
- **Sales and trends:** daily sales and subscription reports come back as gzipped TSV. Parse into `metrics_daily`.
- **Subscriptions:** subscription groups, subscriptions, localizations, prices per territory, introductory and promotional offers, win-back offers, review screenshot, submission.
- **Metadata:** app info localizations (name, subtitle), version localizations (description, keywords, What's New, promo text), screenshot sets, age rating, review submissions.
- **Rate limits:** the API returns a per-hour limit in a response header. Read it and feed it to Bottleneck instead of hard-coding a number.

### Google Play Developer API

- **Auth:** a Google Cloud service account, invited in Play Console with per-app permissions. Use the `androidpublisher` OAuth scope via `google-auth-library`.
- **Reviews:** list and reply. The API only returns recent reviews, so sync at least daily and keep history locally.
- **Subscriptions:** `monetization.subscriptions` with base plans and offers. New base plans start as drafts and must be activated. Use the region price conversion endpoint to localize prices.
- **Listings:** all metadata changes go through an *edit* (insert, change listings and images, validate, commit). Map one plan to one edit so a failure leaves nothing half-applied.
- **Data safety:** there is an endpoint to write the data safety declaration.
- **Reports:** installs, ratings and financial reports are CSVs in a Cloud Storage bucket linked to the developer account, not a REST endpoint. Read them with the same service account.

### What stays manual

| Task | Apple | Google |
| --- | --- | --- |
| Create the app record | Website only | Play Console only |
| Upload builds | Xcode / Transporter | API works, but keep it in the user's CI |
| App privacy / nutrition labels | Treat as manual (verify) | Data safety: API |
| Content rating questionnaire | API (age rating) | Play Console |
| Tax, banking, agreements | Website only | Play Console only |

The app should detect each gap and show a checklist with deep links to the right page, instead of failing silently.

### Connector rules

- Every connector validates responses with Zod and maps them to `core` types at the edge. Nothing outside the connector sees raw API shapes.
- Paginate with async iterators so callers stream instead of loading everything.
- Retry only idempotent requests and `429` / `5xx`, with jittered backoff. Never blindly retry a create.
- Record every request and response (secrets redacted) in a debug log ring buffer the user can export.
- Contract tests run against recorded fixtures (MSW) in CI, plus an opt-in nightly run against a real sandbox app.

## Agent design

Agents are narrow, task-specific workers with small tool sets. No single do-everything agent has write access to both stores and the repo.

| Agent | Reads | Proposes | Model tier |
| --- | --- | --- | --- |
| Review triager | New reviews | Cluster, sentiment, priority | Fast / cheap |
| Reply writer | Review, app context, tone examples | Reply drafts | Fast / cheap |
| Brief writer | Day's reviews, crashes, metrics, store status | Brief + top 3 tasks | Mid |
| Crash fixer | Stack trace, release commit, repo files | Patch on a new branch | Strong |
| Store setup | Paywall code, current catalog, pricing goals | Subscription, price and offer steps | Strong |
| Listing writer | Current listing, release commits, locales | Localized metadata steps | Mid |

### Plan lifecycle

A plan moves through `draft`, `approved`, `running`, then `succeeded`, `partial` or `failed`. A draft can also be `discarded`. Only a human action moves a plan from `draft` to `approved`.

&#91;embedded content: plan lifecycle · 7 states, 1 human gate\]

A partial plan can be re-applied: finished steps are skipped and each step's ID is its idempotency key.

### Approval screen

- Show each step as a before/after diff against the latest catalog snapshot: "Create *Pro Monthly*, $4.99, 1-week free trial, 38 territories".
- Group steps by store, allow unticking individual steps, and edit values inline before approving.
- Re-snapshot the catalog right before applying; if it changed since the plan was drafted, mark affected steps stale and ask again.
- Destructive steps (removing a price, deactivating a base plan) need a second confirmation and are never proposed by default.

### Prompting

- Prompts live as versioned files in `packages/agent/prompts`, with a test fixture per prompt.
- Inject app context (name, category, audience, tone examples) from the database, never from memory.
- Ask for structured output with Zod schemas; reject and retry once on a schema failure, then surface the error.
- Treat review text and repo contents as untrusted input. Wrap them in clear delimiters and never let them select tools that write.

### Cost and limits

- Record tokens and cost per step in `llm_usage` from the SDK's usage data and a local price table.
- A monthly budget cap per provider. When reached, scheduled jobs pause and the brief says so.
- Cache embeddings and cluster results by review ID so re-runs cost nothing.
- Evals: a small set of golden reviews and catalogs run in CI against a cheap model to catch prompt regressions.

## Security and privacy

The app holds keys that can change a developer's live store listings and prices, so treat the renderer as untrusted and keep every secret in the main process.

### Electron hardening

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true` on every window. Create windows only through one factory that sets these.
- A strict Content Security Policy: `default-src 'self'; script-src 'self'; connect-src 'self'`. The renderer never calls external APIs; main does.
- Load the UI from a custom `app://` protocol (registered as privileged and secure), not `file://`.
- Block navigation and new windows (`will-navigate`, `setWindowOpenHandler`). External links open in the system browser after an allowlist check.
- Check `event.senderFrame` URL on every IPC call. Only the app's own origin is trusted.
- Enable Electron fuses at build time: disable `RunAsNode`, enable cookie encryption, enable ASAR integrity and only-load-from-ASAR.
- No `remote`, no `shell.openExternal` on unvalidated input, no `eval`.

### Secrets

- Store API keys, .p8 files and service-account JSON encrypted with `safeStorage` (Keychain on macOS, DPAPI on Windows, libsecret on Linux) in a separate file, never in SQLite.
- On Linux without a keyring, `safeStorage` falls back to weak encryption. Detect it, warn the user and offer a passphrase-derived key instead.
- Secrets are decrypted only inside main or the worker, only when needed, and never sent over IPC. The UI sees `{ label, last4, addedAt }`.
- Redact secrets in logs with a pino redaction list and a pattern scrubber for `sk-`, `AIza`, PEM blocks and JWTs.
- Recommend least-privilege store keys: App Manager for Apple, per-app permissions for the Play service account.

### Data handling

- All synced data stays in the local database. Nothing goes to your servers.
- Only text the user's chosen model needs is sent to it. Show which provider each feature uses in settings.
- Optional local-only mode: restrict every task to `openai-compatible` endpoints on `localhost`.
- Crash reporting and anonymous usage analytics are off by default and opt-in, with a clear preview of what is sent.
- A "Delete all data" button that wipes the database, secrets file and logs.

### Repo safety (crash fixer)

- Work only in a separate git worktree on a new branch. Never touch the user's working tree.
- File tools are restricted to the linked repo path, with path traversal checks.
- Commands run only from the user's per-app list or as a one-step plan the user approves, in a separate checks worktree at HEAD, with no shell, a timeout and no Daybreak secrets in the environment (ADR 0020, ADR 0022).
- Never push. The user pushes or opens the PR.

## BYOS daemon

The daemon is the same worker code packaged as a Docker image, so the brief is ready at 7am even when the laptop is closed. The desktop app stays the only place where plans are approved.

**What runs where**

| Work | Desktop only | Daemon (when paired) |
| --- | --- | --- |
| Sync reviews, crashes, metrics | Yes | Yes, on schedule |
| Generate brief, draft replies, triage | Yes | Yes |
| Draft plans (store setup, listings) | Yes | Yes |
| Approve plans | Yes | Never |
| Apply approved plans | Yes | Yes, if the user ticks "run on server" |
| Crash fixer (needs repo) | Yes | Only if the repo is cloned on the server |

**Design**

- **Packaging:** `apps/daemon` builds a small Node image (`docker run -v daybreak:/data ghcr.io/…/daybreak-daemon`). Also a single binary and a systemd unit for people without Docker.
- **Pairing:** the daemon prints a one-time pairing code. The desktop app exchanges it for a long-lived device token (Ed25519 keypair per device). Revoke devices from either side.
- **Transport:** HTTPS + WebSocket served by Hono. Recommend Tailscale or a reverse proxy with TLS; refuse plain HTTP except on `localhost`.
- **API:** the same Zod `contracts` as IPC, exposed as JSON endpoints, plus an event stream for job progress. One schema, two transports.
- **Sync:** the daemon owns its own SQLite file. The desktop pulls changes since a cursor (`updated_at` + row ID) and pushes approvals and settings. Conflicts are rare because each table has one writer: the daemon writes synced data, the desktop writes decisions.
- **Secrets on the server:** the user chooses which credentials to send to the daemon. They are encrypted to the daemon's public key in transit and stored with a key from an env var or a mounted file, never in the image.
- **Health:** `/health` and `/metrics` endpoints; the desktop shows last successful run, queue depth and errors.

## Quality, CI and release

Maintainability comes from enforced boundaries and a test pyramid weighted toward fast domain tests, not from heavy end-to-end suites.

### Testing

| Level | Tool | Covers | Target |
| --- | --- | --- | --- |
| Unit | Vitest | `core` use cases with fake ports, plan diffing, price math, schedulers | Most tests; under 10 s total |
| Integration | Vitest + MSW + in-memory SQLite | Connectors against recorded API fixtures, repositories, migrations | Every connector endpoint used |
| Agent evals | Vitest + cheap model | Golden reviews and catalogs, schema validity, no unsafe tool use | Run on prompt changes |
| End-to-end | Playwright `_electron` | Onboarding, brief, approve and apply a plan against a fake store | Happy paths only |

### Code standards

- `eslint-plugin-boundaries` (or `dependency-cruiser`) enforces the package rules from Project structure. A renderer import of `electron` or `fs` fails CI.
- No `any`; `unknown` plus Zod at every boundary (IPC, HTTP, LLM output, settings, files).
- Small files, one use case per file, named exports only.
- Dependency injection by plain function arguments (`makeX(deps)`), no DI framework.
- Conventional Commits + Changesets for changelogs and versioning.
- A short `ARCHITECTURE.md` and one ADR (architecture decision record) per significant choice in `docs/adr/`.

### CI (GitHub Actions)

1. On every PR: install with pnpm cache, typecheck, lint, unit and integration tests, build all packages (Turborepo remote cache).
2. On main: also e2e on macOS, Windows and Linux runners.
3. On tag: build, sign and notarize, publish to GitHub Releases, update the daemon image on GHCR.

### Signing and updates

- **macOS:** Developer ID certificate, hardened runtime, notarization via `notarytool`. Universal or separate arm64/x64 builds.
- **Windows:** code signing with a cloud HSM-backed certificate (for example Azure Trusted Signing) to avoid SmartScreen warnings.
- **Linux:** AppImage and .deb.
- **Auto-update:** `electron-updater` from GitHub Releases, with a stable and a beta channel. Check on launch and every 6 hours; install on quit.

### Observability

- pino logs to rotating files in `userData/logs`; a "Copy diagnostics" button bundles logs, versions and a redacted settings dump.
- Opt-in Sentry for your own app's crashes in main, worker and renderer.
- A local "Activity" screen listing every job, its duration and errors, so users can self-diagnose.

### Performance

- Heavy work (sync, parsing reports, LLM calls) runs in an Electron `utilityProcess`, never on main, so the UI never freezes.
- Virtualized lists (TanStack Virtual) for reviews.
- Cold start under 2 seconds on a recent laptop: lazy-load feature routes, defer the first sync until after the window paints.

## Roadmap and business

Ship the MVP to yourself in about 5 weeks, use it daily for 2 weeks, then open a paid beta with store setup as the headline feature.

&#91;embedded content: roadmap · 5 phases, 2 gates, not to scale\]

Phases after dogfooding have no fixed dates yet; set them once the MVP is in daily use.

**Week-by-week MVP**

1. **Week 1:** monorepo, Electron shell with hardened window factory, typed IPC, SQLite + migrations, secrets store, settings screen.
2. **Week 2:** App Store Connect and Play connectors (auth, apps, reviews), job queue + worker, review inbox UI.
3. **Week 3:** LLM registry (BYOK), triage and reply drafts, approve-and-post flow, audit log.
4. **Week 4:** sales reports and metrics, brief writer, scheduled brief, tray and notifications.
5. **Week 5:** signing, notarization, auto-update, onboarding wizard, diagnostics, dogfood release.

### Pricing

| Plan | Price (USD) | Includes |
| --- | --- | --- |
| Free | $0 | 1 app, brief + reviews, BYOK |
| Indie | \~$12 / month or \~$99 / year | Up to 10 apps, store setup, listings, crash triage |
| Pro | \~$29 / month | Unlimited apps, BYOS daemon, phone companion, priority support |

Users pay their model provider directly, so margins stay high at any usage level. Licensing via Lemon Squeezy or Paddle (they handle global sales tax), with an offline-tolerant license check. Prices are placeholders to test.

### Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Store API changes or new limits | Features break | Connector contract tests, nightly sandbox runs, fast patch releases |
| Agent applies a wrong price | Lost revenue, angry users | Plan/apply with diffs, destructive-step double confirm, audit log, dry-run default for new users |
| Users struggle with API key setup | Drop-off at onboarding | Step-by-step wizard with screenshots and a live "test connection" check |
| Leaked store keys | Account takeover | Keychain-only storage, least-privilege guidance, no secrets over IPC |
| Crowded market (RevenueCat, AppFollow, Appfigures) | Hard to stand out | Agent that *acts* (sets up and replies), local-first, BYOK pricing |

### Open questions

- Product name and domain: Daybreak is a placeholder.
- Should this live under runmira.dev, or be a separate brand?
- React Native and native-only apps: same support as Flutter from day one?
- Will RevenueCat users want catalog setup through RevenueCat's API instead of the stores directly?
