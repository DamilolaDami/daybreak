# Rollout control and Android vitals

Date: 2026-12-05

## Context

The agent can find why a release crashes (ADR 0009, 0017) but can't see whether the new version is worse than the last, or stop it reaching more people. Both stores roll releases out in stages: Apple's 7-day phased release and Google Play's staged rollout on the production track.

## Decision

- **Reads:**
  - `get_rollouts` reads the App Store phased release of the newest released version (state, day, Apple's 1/2/5/10/20/50/100% schedule) and the Play production track. Play reads open an edit and delete it.
  - `get_play_vitals` reads daily user-perceived crash and ANR rates by version code from the Play Developer Reporting API, up to the newest complete day Google reports. It uses the same service account with the `playdeveloperreporting` scope, and if the API is off in the Cloud project it says so.
  - `get_release_diff` shows commits, a file summary and a bounded patch between two release tags (version-sorted) at the linked repo.
- **Writes are plans** (`rollout` kind). App Store: pause, resume or complete the phased release. Play: halt, resume, change the staged share, or complete, inside one edit that's committed only when something changes. Every executor re-reads the state first.
- **Stopping is easy; widening is guarded.** Pause and halt need one approval. Completing a rollout, or raising the staged share, is a destructive step that needs the second confirmation. The prompt tells the agent to stop a bad rollout first and never to propose widening one unless asked.

## Consequences

Vitals cover Google Play only; Apple has no comparable per-version rate API, so App Store crash comparisons still come from Sentry. Play vitals lag by a day or two, so a spike from this morning shows in Sentry before it shows in vitals. The Reporting API must be enabled once in the service account's Cloud project.
