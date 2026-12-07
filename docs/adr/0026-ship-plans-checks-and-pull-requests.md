# Ship a release as one plan, pre-submission checks, and pull requests

Date: 2026-12-07

## Context

ADR 0023 stops at testers: Daybreak builds and uploads to TestFlight or Play's internal track, and the release itself (attach, What's New, submit; or a production rollout) was a separate plan drafted after Apple finished processing. Users asked for "ship it" as one approval.

The readiness check only looked at the primary language and missed rejections Apple raises at submission or upload: text over the limits, empty fields in other languages, subscriptions missing metadata, an empty permission prompt, no privacy manifest.

Fix branches and kept changes (ADR 0025) stay on the machine. Getting them reviewed meant leaving Daybreak to push and open a pull request.

## Decision

- **Ship plan (`kind: 'ship'`).** `propose_ship_release` builds one plan from the latest commit.
  - App Store: create the version (or keep it), build and upload, `asc.ship.attach`, What's New, submit.
  - Google Play: build and upload to internal testing, then `play.ship.promote` to a share of production (default 10%).
  - Submitting and releasing to production are destructive steps, so the user confirms them a second time.
- **Steps read an earlier step's result.** The attach and promote steps carry `uploadStepId`; the worker reads that step's stored result. The upload reports the version and build number (read from the `.ipa`'s Info.plist before uploading) or the version code. Plans stay linear; no general output-passing.
- **Waiting is an ensure.** Attach polls Apple every minute for the build with that version and build number, for up to an hour (configurable from 5 to 90 minutes). On timeout it fails with a retryable error; applying the plan again skips finished steps and picks up the wait. A build of another version, or one Apple marks invalid, fails the step.
- **Production release is an ensure too.** A release with these version codes already rolling out or completed is left alone. Another rollout in progress or halted is refused, never replaced. A 100% release replaces the live completed release; a staged one sits next to it.
- **More pre-submission checks.** These are added to readiness, so they also block submit plans:
  - text over Apple's limits in every language (description 4000, keywords 100, promotional text 170, What's New 4000, name and subtitle 30, counted in characters)
  - empty required fields in other languages
  - subscriptions in `MISSING_METADATA`
  - from the linked code folder: empty `NS…UsageDescription` strings (missing) and no `PrivacyInfo.xcprivacy` (a warning, since not every app needs one)
  - The code checks read the working tree with `git ls-files`, skipping Pods, build output and test targets.
- **Pull requests (`propose_pull_request`, step `github.pr.open`).**
  - Only `daybreak/` branches; the plan pins the branch's commit, and the step refuses if it moved.
  - Pushes with the user's own git as `refs/heads/X:refs/heads/X` to origin: no force, no `+`, hooks off. A diverged remote fails the step.
  - Then opens the pull request with the user's `gh` login. An open pull request for the branch is returned instead of a second one.
  - Push is the one git call allowed the user's `SSH_AUTH_SOCK`.

## Consequences

- A ship plan can sit "partly applied" for up to an hour while Apple processes the build. The plan card shows the wait; re-applying is safe.
- The version string must match what the build produces. The agent is told to read it from the project; the attach step refuses a mismatch instead of attaching the wrong build.
- Repo checks only see what's in the folder, not the built binary: a privacy manifest that comes from a dependency still shows as a warning.
- Daybreak now pushes, but only an approved `daybreak/` branch, never forced, to origin under its own name.
