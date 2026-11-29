# Daybreak

A morning brief and store-ops agent for indie mobile developers. Electron,
local-first, bring your own model keys (or your Claude / ChatGPT subscription
via the local CLIs).

- Product spec: [docs/spec.md](docs/spec.md)
- Rules for every contributor and coding agent: [AGENTS.md](AGENTS.md)

## Getting started

Requires Node 22.12+ and pnpm 12.

```bash
pnpm install        # also rebuilds better-sqlite3 for Electron
pnpm dev            # Electron with HMR
pnpm typecheck && pnpm lint && pnpm test
```

The `db` package's tests run under Electron's Node (`ELECTRON_RUN_AS_NODE`),
so the native SQLite module only ever needs one build.

New schema change: edit `packages/db/src/schema.ts`, then

```bash
pnpm --filter @daybreak/db db:generate
```

## Layout

```
apps/desktop      Electron: main, preload (sandboxed CJS), worker (utilityProcess, sole DB writer), renderer (React)
packages/contracts  Zod schemas: IPC contract, entities, errors, events
packages/core       domain ports + use cases, no I/O
packages/db         Drizzle schema, migrations, repositories, durable job queue
packages/agent      PlanBuilder + applyPlan (the only path that writes to stores)
packages/llm        BYOK registry + local Claude Code / Codex CLI discovery
packages/secrets    encrypted secret file (cipher injected: safeStorage in main)
packages/ui         Button, IconButton, Tip, design tokens
```

## Status

Week 1 of the MVP plan: shell, hardened window, typed IPC, SQLite +
migrations, secrets store, job queue, plan/apply engine, UI primitives.
Next: App Store Connect and Google Play connectors (week 2).
