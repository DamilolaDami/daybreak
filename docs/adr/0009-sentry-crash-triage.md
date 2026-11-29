# Sentry crash triage (read-only)

Date: 2026-11-29

## Context

The spec's crash triage reads new and spiking crashes from Sentry and ties them to the release that introduced them. Sentry auth tokens are strings, like RevenueCat's, and an app's Sentry project can't be derived from its bundle id.

## Decision

- **Token.** A Sentry auth token (read scopes: org, project, issue & event) is entered once in a masked field in Settings → Store keys, under the same rules as ADR 0005. It is verified by listing projects, stored only in the safeStorage-backed secret store, and reaches the worker only through `secret.forCredential` for one sync. Addresses are `https://` only; region URLs from Sentry are followed only on `*.sentry.io`.
- **Links.** Which project an app reports to is kept in the token's metadata as JSON (`links`). Connecting auto-links an app only when exactly one project slug matches its name; otherwise the user picks in the app's Crashes tab.
- **Sync.** Every 30 minutes the worker reads up to 50 unresolved issues per linked project with 14 days of daily counts, and the first release for at most 12 issues per sync. Rows go to `crash_issues`; issues that leave Sentry's unresolved list are marked resolved.
- **Signals.** A spike is today's events ≥ 10 and ≥ 3× the median of the previous 7 days. An issue is new for 24 hours after it's first seen. Alerts fire only when an issue's signal changes, and respect mute rules and a Crashes notification setting.
- **Agent.** `list_crashes` and `get_crash` are read-only. Stack traces are fetched in main at the moment of use, trimmed (last 40 frames, 5 source lines each, a few tags with no user data), and fenced as untrusted. The agent can't resolve issues or change code; fix branches are a separate, later decision that goes through the plan engine.

## Consequences

Only the first page of issues (by frequency) is synced, so very long tails are left in Sentry. Daily buckets come from Sentry's 14-day stats, so "today" is the current UTC day so far, not a rolling 24 hours.
