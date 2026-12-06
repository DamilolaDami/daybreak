# Agents run the user's commands

Date: 2026-12-06

## Context

Agents can read code (`search_repo`, `read_repo_file`) but can't run anything: Claude Code starts with `--tools ""` and Codex with `--sandbox read-only`, and Daybreak's own tools never spawn a process. ADR 0020 allowed exactly one command per app, the test command, and only inside a fix-branch plan. So the agent can't answer "does `flutter analyze` pass on main?", can't check a fix idea against the tests before proposing it, and can't run a fastlane lane even when the user asks.

Turning the CLIs' own shell back on would only help Claude Code users, would let any text the model reads (a review, a README) steer a real shell, and would run in the user's checkout. This builds on ADR 0020 instead.

## Decision

- **One tool, the same for every model.** `run_command` on Daybreak's MCP server, so Claude Code, Codex and API-key models behave the same. The CLIs keep `--tools ""` / `--sandbox read-only`. `list_commands` shows what the user allows and what the repo suggests.
- **The user's list per app** (Settings → Apps → Commands, table `app_commands`): a label, argv, a folder inside the repo, a 1–30 minute limit and a mode:
  - **Runs without asking**: checks such as `flutter analyze`, `./gradlew lint`, `xcodebuild -list`, tests. They run as soon as the agent asks, like a read.
  - **Asks first**: anything else (builds, fastlane lanes). Same path as a command not on the list.
- **Suggested, never added by the agent.** Daybreak reads the repo at HEAD (`pubspec.yaml`, `gradlew`, `*.xcodeproj`, `Package.swift`, `package.json` scripts, `fastlane/Fastfile` lanes) and suggests commands with a sensible mode. Only a click in Settings or on a chat card adds one. No agent tool can add, change or upgrade a command.
- **Everything else is a plan.** A command that isn't on the list as "Runs without asking" becomes a one-step plan (`kind: 'command'`, step `repo.command.run`), so it goes through the plan engine and `audit_log` like any write (AGENTS.md §2.1). The chat card shows the exact command, folder and the agent's reason, with **Run**, **Always allow** and **Don't run**. Run approves the plan from the card; the card is the review screen for a single step. Always allow adds the command to the list, then runs it.
- **Where it runs.** A dedicated "checks" worktree per app under Daybreak's worktree folder, detached at the repo's HEAD, reset (`reset --hard`, `clean -fd`) before every run. The user's checkout, branch and uncommitted files are never used. Ignored build output (`build/`, `.dart_tool/`) is kept between runs so the second run is fast. One run per app at a time.
- **How it runs.** The ADR 0020 runner: `spawn` with no shell, its own process group, PATH plus the toolchain allowlist, `CI=true`, none of Daybreak's variables or tokens, SIGTERM then SIGKILL at the limit. Output streams to the chat card live and can be stopped. The agent gets the last 200 lines, fenced as untrusted data.
- **Audit.** Plan runs are audited by the engine. "Runs without asking" runs write their own `audit_log` row (`command.run`) with argv, folder, exit code and duration.

## Consequences

- A command runs the repo's code with the user's permissions, as it would in their terminal. The gate is the user's list, or the user's click on the exact argv. A user can mark a publishing command "Runs without asking"; suggestions never do.
- Untracked files (`.env`, local signing config) aren't in the checks worktree. Builds that need them fail there; that's deliberate, since secrets stay out.
- The test command (ADR 0020) stays separate: it is part of fix plans and runs in the fix branch's worktree.
- This supersedes the spec's "no shell commands in v1" line.
