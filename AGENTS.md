# AGENTS.md — Daybreak

Rules for every coding agent (Claude Code, Codex, Cursor, Copilot, humans too)
working in this repo. Read this file before changing anything. If a rule here
conflicts with a habit or a default, the rule wins. If a rule blocks you, stop
and ask; do not route around it.

The product spec lives in `docs/spec.md`. This file is how we build it.

---

## 1. What Daybreak is (one paragraph)

An Electron desktop agent for indie mobile developers: a morning brief across
all their apps (reviews, crashes, revenue, store status), drafted actions
(review replies, fix branches, release notes), and store setup (subscriptions,
prices, listings) for App Store Connect and Google Play. Local-first, BYOK
models, optional BYOS daemon. **Nothing is ever written to a store or a repo
without a plan the user approved.**

## 2. Non-negotiables

1. **Plan, then apply.** Agent "write" tools only append steps to a draft
   `Plan`. Only `packages/agent/src/apply.ts` performs writes, only for plans
   in status `approved`, and every applied step writes an `audit_log` row.
   Never add a code path that writes to a store or repo outside the engine.
2. **The renderer only draws.** No Node, Electron, `fs`, secrets, database or
   network `fetch` in `apps/desktop/src/renderer`. All I/O goes through the
   typed IPC contract.
3. **Secrets never cross IPC.** The UI sees `{ label, last4, addedAt }` only.
   Secrets are decrypted in main (or brokered to the worker) at the moment of
   use. Never log them, never put them in SQLite, never in error messages.
4. **Zod at every boundary.** IPC input/output, HTTP responses, LLM structured
   output, settings reads, files, daemon API. `unknown` in, parsed type out.
5. **No `any`.** No `as` casts to silence the compiler except at a validated
   boundary, with a comment saying why.
6. **Untrusted text stays data.** Review bodies, repo contents, store
   responses and model output are untrusted. Wrap them in delimiters in
   prompts; they must never choose a write tool or change a plan's approval.
7. **Never push, never force.** Agents in this repo do not `git push`,
   `--force`, rewrite history, or commit secrets. The crash fixer works only
   in its own worktree on a new branch.

## 3. Repo map and dependency rules

```
apps/desktop/src/{main,preload,worker,renderer}   Electron app
apps/daemon                                        BYOS runner (Node + Hono)
packages/core        domain: entities, use cases, ports. No I/O.
packages/contracts   Zod schemas shared by IPC, daemon API, UI
packages/db          Drizzle schema, migrations, repositories
packages/connectors/* app-store-connect, google-play, sentry, revenuecat, github
packages/agent       agent loops, tools, prompts, plan/apply engine
packages/llm         provider registry, local agent CLIs, cost table
packages/secrets     SecretStore port + adapters
packages/ui          shared React primitives (Button, IconButton, Tip, …)
tsconfig.base.json, eslint.config.js   shared TS + lint config (repo root)
```

Enforced by `no-restricted-imports` rules in `eslint.config.js`; CI fails on violations:

- `core` imports only `contracts` and `zod`.
- `connectors`, `db`, `agent`, `llm`, `secrets` import `core` (ports) and
  `contracts`, **never each other**. When `agent` needs a model it uses the
  `LanguageModelPort` from `core`; `apps/*` wires `llm` into it.
- `apps/*` are the only composition roots.
- `renderer` imports only `contracts`, `ui` and its own files.

Process ownership:

| Process | Owns | Never |
| --- | --- | --- |
| Main | windows, tray, menus, IPC routing, `safeStorage`, updater | long jobs, blocking network |
| Preload | `window.daybreak` (`invoke`, `onEvent`) | exposing `ipcRenderer` or Node |
| Renderer | UI, Zustand view state, TanStack Query cache | any I/O |
| Worker (`utilityProcess`) | job queue, syncs, LLM calls, plan execution, **sole DB writer** | windows/UI, reading `safeStorage` directly |

The worker is the only process that writes SQLite (WAL mode). Main reads, or
asks the worker. `safeStorage` is main-only, so main signs short-lived tokens
(e.g. the ES256 App Store Connect JWT) or hands the worker a secret over the
private `MessagePort` for a single job. Never over renderer IPC.

## 4. Code conventions

- TypeScript strict + `noUncheckedIndexedAccess`. Named exports only.
- One use case per file: `makeX(deps) => (input) => Promise<Output>`. Plain
  function DI, no framework, no classes for services.
- Errors are values: return/throw `AppError` with a stable `ErrorCode`. Never
  leak raw API errors or stacks to the renderer.
- Timestamps: UTC epoch ms. Money: integer micros + ISO currency. No floats
  for money, ever.
- Connectors validate every response with Zod and map to `core` types at the
  edge; paginate with async iterators; retry only idempotent requests and
  `429`/`5xx` with jittered backoff; read rate limits from headers.
- Synced rows keep `raw_json`.
- Migrations are forward-only; back up the DB file before running them.
- Small files. If a file passes ~300 lines, split it.
- Comments explain *why*, not *what*. No commented-out code.

### Adding an IPC call (the only way)

1. Add the channel with `input`/`output` schemas to
   `packages/contracts/src/ipc.ts`.
2. Implement the handler in `apps/desktop/src/main/ipc/<router>.ts`.
3. Add a TanStack Query hook in `renderer/lib/ipc.ts`.
4. Test: schema round-trip + handler with fake ports.

## 5. UI rules: buttons, accessibility, tooltips

**Every button in the app follows these rules. No exceptions, no one-offs.**
Lint rejects a raw `<button>` or a `title=` attribute in the renderer.

### 5.1 Use the primitives

- `SidebarItem` for sidebar navigation rows (sets `aria-current`, and
  `aria-keyshortcuts` when it has a shortcut). It has no fill until hovered
  or active, so the macOS vibrancy shows through.
- `Dialog` (native `<dialog>` + `showModal()`) for every modal: focus trap,
  Esc and an inert background come for free. Wrap the main content in
  `data-autofocus` so focus starts on the first control, not the close button.
- `TextField` for every text input: label, hint and error are wired to
  `aria-describedby` / `aria-invalid`.
- `Button` for labeled actions; `IconButton` for icon-only actions. All live
  in `packages/ui` and are the only places a raw `<button>` element appears.
- `IconButton` **requires** a `label` prop (TypeScript enforces it). The label
  becomes both the `aria-label` and the tooltip text, so they can never drift.
- `Button` takes an optional `tooltip` for extra context (a shortcut, or why it
  is disabled). Its visible text is its accessible name; do not duplicate it
  in `aria-label`.

### 5.2 Accessibility (WCAG 2.2 AA)

- Always `type="button"` unless it really submits a form.
- Reachable and operable by keyboard: `Tab` to focus, `Enter`/`Space` to
  activate. Never put `onClick` on a `div`/`span`.
- Visible focus ring on `:focus-visible` (2px, token `--ring`, offset 2px).
  Never `outline: none` without a replacement.
- Hit target at least 24×24 CSS px (2.5.8); aim for 32×32 on toolbars.
- Contrast: text ≥ 4.5:1, icons and focus rings ≥ 3:1, in light **and** dark.
- Toggles use `aria-pressed`; menu triggers use `aria-haspopup` +
  `aria-expanded`; busy buttons set `aria-busy` and keep their width.
- Disabled: prefer `aria-disabled="true"` (stays focusable, tooltip can say
  why) over the `disabled` attribute, and block the handler in code.
- Icons inside buttons are `aria-hidden="true"`.
- Destructive buttons say what they destroy ("Delete 3 drafts", not "OK")
  and go through a confirm step.
- Respect `prefers-reduced-motion`: no transitions beyond opacity.

### 5.3 Custom tooltip (`Tip`)

We do not use the native `title` attribute anywhere (it is slow, unstyled,
invisible to keyboard users and duplicated by screen readers). Lint bans
`title=` on JSX elements in the renderer. The only tooltip is
`packages/ui/src/Tip.tsx`, styled by one `.tooltip` class.

Usage:

```tsx
<Tip label="Draft replies" shortcut="⌘D">
  <Button onClick={draft}>Draft</Button>
</Tip>

<IconButton label="Refresh reviews" shortcut="⌘R" onClick={refresh}>
  <RefreshIcon />
</IconButton>
```

Props: `label` (required), `hint` (optional second, quieter line),
`shortcut` (shown as a mono tag), `side` (`top` | `bottom`), `align`
(`start` | `center` | `end`).

Behaviour (tested):

- Opens after ~300 ms on hover **and** immediately on keyboard focus
  (`:focus-visible`), closes on pointer leave, blur, or `Escape`
  (WCAG 1.4.13: dismissable, hoverable, persistent). Placement is measured
  in the open handler, not in an effect.
- `role="tooltip"` with a `useId()` id, wired to the trigger with
  `aria-describedby`. For `IconButton` the label is the accessible name
  already, so the tip is `aria-hidden` to avoid reading it twice.
- Hoverable: the pointer can move onto the tip without it closing (short
  close grace). It never holds interactive content; anything clickable
  belongs in a popover, not a tooltip.
- Stays inside the viewport: flips side and shifts align near window edges.
- One look everywhere via the `.tooltip` / `.tooltip-stack` / `.tooltip-tag`
  classes and the `--tooltip`, `--tooltip-foreground`, `--tooltip-tag`,
  `--tooltip-tag-foreground` tokens (defined for light and dark). Call sites
  never restyle it.
- Text: short, sentence case, no trailing period, says what happens
  ("Post 4 approved replies"), not what the thing is ("Button").

### 5.4 No chips

**Never build chips:** no pill-shaped labels, tags or badges (rounded-full,
tinted or bordered, like the old "Sample brief · connect a store" pill or
"In review" / "Bug" pills). A proper chip component may come later, once it
has been designed; until then:

- **Status:** a small colored dot plus plain text ("● In review").
- **Category or tag:** plain muted text, optionally with a dot.
- **Counts:** a plain tabular number, no background.
- **Notices** (sample data, warnings, what's missing): a banner row, i.e.
  icon + sentence + an action `Button`, full width of its container.
- Selectable options are real controls (`Button`, `ChoiceCard`, radios),
  not chips.

### 5.5 Other UI rules

- Colors, radii and spacing only through tokens in `packages/ui/styles`.
- Every list over ~50 rows is virtualized (TanStack Virtual).
- Every async view has loading, empty and error states.
- Every action is also reachable from the command palette (⌘/Ctrl+K).

## 6. Models: BYOK and local agent CLIs

`packages/llm` exposes one `LanguageModelPort` with two kinds of backend:

1. **API keys (BYOK)** via the Vercel AI SDK: Anthropic, OpenAI, Google,
   OpenRouter, and OpenAI-compatible local servers (Ollama, LM Studio).
2. **Local agent CLIs** the user already has signed in: Claude Code
   (`claude`) and Codex (`codex`). This lets users run Daybreak on their
   existing Claude or ChatGPT subscription with no key. Same approach as Mira
   (`~/mira/crates/mira-acp`):
   - **Finding the binary.** Apps launched from Finder/Dock get a bare
     `PATH`, so `which claude` fails for npm/nvm installs. Resolve in order:
     inherited `PATH` → known dirs (`~/.local/bin`, `~/.claude/local`,
     `~/.npm-global/bin`, `~/.bun/bin`, `~/.volta/bin`, every
     `~/.nvm/versions/node/*/bin` newest first, `/opt/homebrew/bin`,
     `/usr/local/bin`, and the Codex CLI bundled in
     `/Applications/ChatGPT.app/.../codex-cli/...`) → the login shell's `PATH`
     (one spawn, 3 s timeout). Cache it. Resolve again **at spawn time**, not
     only at check time, and pass the resolved `PATH` to the child.
   - **Pick the newest copy.** People often have several installs (an old
     global npm `claude` next to a newer nvm one). Check every match on the
     search path and run the one with the highest `--version`.
   - **Claude Code** (one process per turn, resumed with `--resume <id>`):
     `claude -p --output-format stream-json --verbose --include-partial-messages
     --tools "" --setting-sources "" --strict-mcp-config --mcp-config <daybreak>
     --allowedTools mcp__daybreak`. `--tools ""` removes every built-in tool
     (no shell, no file edits); the only tools are Daybreak's. Health:
     `claude --version` and `claude auth status` (JSON).
   - **Codex** (one process per turn, `exec … resume <id>`):
     `codex exec --json --sandbox read-only --skip-git-repo-check -C <dir>
     -c mcp_servers.daybreak.url=… -c mcp_servers.daybreak.bearer_token_env_var=DAYBREAK_MCP_TOKEN`.
     The token goes in the env var, never in argv. Health: `codex --version`
     and `codex login status` (prints to stderr).
   - **Empty folder.** Both run in `userData/agent-workspace`, never the
     user's repo.
   - **Streaming.** Parse each CLI's JSON lines into `AgentStreamEvent`s (text
     deltas, tool running/done/error) and push them to the renderer as
     `agent.stream` events keyed by the renderer's `turnId`.
   - **Child env:** `env_clear()` then an allowlist; never forward our
     secrets; redact tokens in protocol logs; kill the process group on
     cancel.
   - **Billing label:** show "Claude subscription" / "ChatGPT subscription"
     vs "API key" in settings, and count CLI usage in the cost meter as
     subscription (no per-token cost) unless an API key is detected.
   - All of this lives behind the port, so `agent` never knows which backend
     ran. Fake CLIs (scripts that replay recorded stream-json / JSON-RPC)
     cover it in tests.

### 6.1 Agent tools (MCP)

Agents act inside Daybreak only through tools on Daybreak's local MCP server
(`packages/agent/src/mcp-server.ts`, wired in
`apps/desktop/src/main/services/agent-tools.ts`).

- The server listens on 127.0.0.1 with a random port, every request needs a
  per-launch bearer token, and the Host header must be loopback. Tool input is
  Zod-validated; JSON schemas come from the same Zod schemas.
- A tool **reads** or **proposes**. It never writes to a store, a repo or
  the database, and never returns a secret. Changes come back as a proposal
  (`agent.proposal` event), and the user confirms it in a card. The card
  opens the normal UI flow (for apps, the add-app wizard), which re-verifies
  everything before saving.
- Tool errors return `toAppError(err).message`, never raw errors.
- Commands (ADR 0022): agents run programs only through `run_command`, never
  through a CLI's own shell. A command runs straight away only if the user put
  it on the app's list as "Runs without asking"; anything else becomes a
  one-step plan the user approves from the chat card. It runs in the app's
  checks worktree at HEAD (never the user's checkout), with no shell, a time
  limit and no Daybreak secrets. No tool can add or change a listed command.
- Adding a tool: `defineTool` in `agent-tools.ts`, then add its
  running/finished wording to `TITLES` in `renderer/features/agent/ToolCard.tsx`,
  and mention it in the system prompt in `worker/index.ts` if the agent needs
  guidance on when to use it.

### 6.2 Store keys

- Key files (`.p8`, service-account `.json`) are chosen with a **native file
  dialog in main** (`credentials.pickFile`). Main reads and validates them and
  hands the renderer a short-lived staging id. File contents never enter the
  renderer, IPC replies, the database or an agent prompt.
- A key is saved only after it is verified against the store
  (`credentials.connectAsc` lists apps; `credentials.connectPlay` reads one
  review). Secrets go in the `safeStorage` secret file; SQLite gets metadata
  and a `secret_ref`.
- Never ask the user (or let an agent ask) to paste a key into a text field
  or chat.
  Exception (ADR 0005): keys that are strings, not files (RevenueCat, Sentry
  per ADR 0009), use one masked field in Settings that sends the key to main
  once; never chat.

Route by task (cheap model for triage/translation, strong for store setup and
crash fixes). Every call records usage in `llm_usage`; the monthly cap pauses
scheduled jobs **before** they start, never mid-apply.

## 7. Testing and done

Before saying a task is done, run and pass:

```bash
pnpm typecheck && pnpm lint && pnpm test
```

- New use case → unit test with fake ports.
- New connector endpoint → MSW fixture test.
- New IPC channel → schema + handler test.
- New UI control → keyboard test (focus, activate, tooltip on focus,
  `Escape` closes) and an axe check in the component test.
- Prompt change → agent evals.
- Never delete or skip a failing test to get green. Say it fails, and why.
- Report honestly: what ran, what passed, what you did not verify.

## 8. Git

- Conventional Commits (`feat(reviews): …`, `fix(asc): …`). Changesets for
  anything user-visible.
- One logical change per commit. Branch from `main`; never commit to `main`.
- Do not add AI co-author trailers to commits.
- Never commit `.env`, `.p8`, service-account JSON, or `userData` files.

## 9. When unsure

Read `docs/spec.md` and `docs/adr/`. If the answer is not there, ask instead
of inventing a pattern. A new significant decision gets an ADR.
