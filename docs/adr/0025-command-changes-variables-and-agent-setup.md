# Commands on uncommitted work, kept changes, variables, and agent-proposed setup

Date: 2026-12-07

## Context

ADR 0022 let agents run the user's commands, with three gaps the first users hit at once:

- Commands only saw HEAD, so "does my change pass analyze?" was unanswerable before committing.
- The checks worktree is reset before every run, so a command that fixes things (`dart format`, `eslint --fix`, codegen) did the work and threw it away.
- Many builds need a variable (`FLUTTER_ENV=ci`, `GRADLE_OPTS=…`), and argv had nowhere to put one.

And setup was manual: the agent could suggest commands but the user had to type every one into Settings, the test command and release builds included. ADR 0022 said no tool may add or change a listed command.

## Decision

- **Run with uncommitted work (`withUncommitted`).** After the usual reset at HEAD, Daybreak copies the user's uncommitted changes into the checks worktree: `git diff HEAD --binary` applied with `git apply`, plus untracked files that aren't ignored. Regular files only (symlinks skipped), at most 500 files and 5 MB each. The user's checkout is only read, never written.
- **Keep what a command changes (`keepChanges`).** After the run, Daybreak stages everything in the worktree and keeps the diff against HEAD in memory, keyed by run. The agent gets the list of changed files, then may call `propose_command_changes` with a `daybreak/<slug>` branch name and a commit message. That builds a one-step plan (`repo-changes`, step `repo.changes.commit`). On approval the worker creates a new worktree on a new branch at the same base commit, applies the patch and commits. Never pushed, never in the user's checkout; an existing branch is refused; re-applying is idempotent. Patches over 2 MB are refused. `keepChanges` and `withUncommitted` can't be combined, because the branch is cut from a commit and would silently drop the user's own edits.
- **Variables on listed commands.** `app_commands.env_json`, up to 20 names (`[A-Za-z_][A-Za-z0-9_]*`), values up to 500 characters. Names that change how programs load or where they look are refused: `PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`, `TMPDIR`, `NODE_OPTIONS`, `BASH_ENV`, `ENV`, `IFS`, `LD_*`, `DYLD_*`, `GIT_*`, `DAYBREAK_*`, `ELECTRON_*`. Variables come only from the saved list, read by the worker at run time; `run_command` has no variable input. Settings says not to store secrets here; they are plain text in SQLite.
- **The agent may propose setup; only approval saves it.** This relaxes ADR 0022. `propose_command_setup` takes listed commands (with modes and variables), the test command and release builds, and builds one `command-setup` plan. Each step is marked add, update or keep against what is saved now, and a "Runs without asking" command says so in its step ("the agent can run it any time"). Nothing is saved until the user approves the plan; the worker then saves through the same repositories Settings uses, and the engine writes `audit_log`. The prompt tells the agent to propose "Runs without asking" only for read-only checks.

## Consequences

- A user who approves a setup plan without reading it can give the agent a command that runs without asking. The step text makes that explicit, and the same is true of the "Always allow" click today.
- Kept changes live in worker memory: they are lost on restart, and the agent has to run the command again. That keeps unreviewed patches out of the database.
- Variables are visible to anyone who can read the database. Secrets belong in the user's own tooling (keychain, `.env` ignored by git), not here.
