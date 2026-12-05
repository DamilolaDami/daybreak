# Running the user's tests in fix branches

Date: 2026-12-05

## Context

ADR 0017 lets the agent propose a fix branch but never run anything, matching the spec's "no shell commands in v1". A fix nobody has tested is much less useful, and the spec planned "an allowlist (`flutter test`, `xcodebuild test`) with a timeout and user approval". This supersedes that line for this one case. Fixes also couldn't add a regression test or remove a file.

## Decision

- **The user chooses the command; the agent never does.** Each app can have one test command (Settings → Apps → Tests): argv, a folder inside the repo and a 1–30 minute limit, stored in `app_test_commands`. No agent tool can set or change it.
- **It runs only as a plan step.** When a command is set, `propose_crash_fix` adds `repo.test.run` after the edits and before the commit. The plan shows the exact command, so approving the plan approves running it. At run time the worker compares the step with the command in Settings and refuses if they differ, so an old or altered plan can't run something else.
- **How it runs:** directly with `spawn` (no shell, so `&&`, pipes and variables are just arguments), in the fix branch's worktree only, in its own process group, with an environment of PATH (the login-shell PATH, as for the agent CLIs), `CI=true` and a short toolchain allowlist (`HOME`, `JAVA_HOME`, `ANDROID_HOME`, `FLUTTER_ROOT`, …). None of Daybreak's own variables or tokens are passed. On timeout the whole group gets SIGTERM, then SIGKILL after 5 seconds.
- **Failure stops the plan before the commit** with `TESTS_FAILED` and the last output lines. "Skip this step" lets the user commit anyway.
- **Fix branches can add and delete files.** New files must not exist at HEAD; deletions are destructive steps (second confirmation) and are applied only if the file still has the drafted hash.

## Consequences

The tests run the repo's own code with the user's permissions, as they would in a terminal; approval of the plan is the gate. On Windows, commands that are `.cmd`/`.bat` scripts (such as `flutter`) need the full script name, since there's no shell; process-group kill falls back to killing the direct child.
