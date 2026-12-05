# Crash fix branches

Date: 2026-12-05

## Context

ADR 0009 kept crash triage read-only and deferred fix branches to "a separate, later decision that goes through the plan engine". The spec's fix branch: the agent reads the stack trace and repo, proposes a patch on a new git branch, and never pushes.

## Decision

- **Reads at HEAD, through git.** `search_repo` (`git grep` over the HEAD tree) and `read_repo_file` (`git show HEAD:path`) read only tracked files of the linked repo's latest commit. Untracked files such as `.env` can't be read, and nothing outside the repo is reachable. Output is fenced as untrusted.
- **Proposal = exact edits.** `propose_crash_fix` takes a commit title, an explanation and up to 20 find/replace edits. Main reads the files at HEAD, checks every `find` appears exactly once, and saves a `crash-fix` plan: create worktree branch → one step per file (with before/after SHA-256 and a −/+ diff for review) → commit.
- **Applied only by the engine, in its own worktree.** The worker creates `daybreak/fix-<slug>-<sha7>` with `git worktree add` under `userData/worktrees/<appId>/`, so the user's checkout, current branch and uncommitted work are never touched. Edits apply only when the file still has the drafted hash; re-running a step is a no-op.
- **No code from the repo runs.** git runs with a minimal environment, `core.hooksPath=/dev/null`, `core.fsmonitor=false`, `--no-verify` and no terminal prompts. There is no push code path; the user reviews, tests and pushes.

## Consequences

Fixes are limited to edits of existing tracked text files (no new or deleted files) and are based on HEAD, so uncommitted changes aren't included. Commits use the user's git identity; if none is set the step fails with a clear message. Worktrees stay until the user removes them (`git worktree remove`); cleaning them up from Daybreak is future work. Running tests in the worktree (the spec's later allowlist) is not part of this decision.
