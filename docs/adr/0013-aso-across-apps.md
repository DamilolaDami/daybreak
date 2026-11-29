# Search & ASO across apps, audit, ideas, alerts and A/B tests

Date: 2026-11-29

## Context

Search & ASO (ADR 0012) lived only on each app's page, so comparing apps meant opening each one. It also showed data without saying what to do about it.

## Decision

- **Both places.** A sidebar view (⌘4) answers "which app needs attention": each app's 30-day funnel against the 30 days before (sorted by the biggest drop in Get taps), the week's biggest rank moves across all tracked terms, and competitors that rank above more than one of your apps. The per-app tab stays for the detail and the fixes. Apps with analytics off can be turned on together; it's one plan per app because a plan belongs to one app.
- **Listing audit** (`auditListing` in core, facts only). The name, subtitle and keyword field are indexed together. The audit flags unused characters, spaces after commas, keywords repeated from the name or subtitle, duplicate keywords, "app" as a keyword, missing subtitle or promotional text, and fewer than 3 (or 6) screenshots. It produces a cleaned keyword field that can be proposed as an ordinary listing plan, when a version is being prepared.
- **Keyword ideas** (`keywordIdeas`): tracked terms ranked 11–30, words that at least two competitors above you use in their names, and words that at least three of your reviews use. Terms already in the listing or tracked are left out. No search volume is shown or estimated.
- **Brief alerts** (`asoAlerts`): a tracked term that fell 5 or more places in a week (or out of the top 200), or Get taps per page view down by at least 30% for a source with 50+ page views in both weeks. At most one alert per app (the worst), as a brief task of kind `aso` ranked below crashes and unhappy reviews.
- **Rank history**: a 30-check sparkline per keyword, better ranks drawn higher, with a text summary for screen readers.
- **A/B tests: tracking only.** Apple's API lists Product Page Optimization experiments (state, traffic split, dates, variants) but publishes no results. It also doesn't document how to start one or attach screenshots to a variant. Daybreak lists tests and marks their start and end on the funnel chart so their effect is visible, and the agent can read them. Creating tests is deferred until the write API can be verified against a real account.
- **Agent:** an `audit_listing` tool returns the audit, ideas and tests.

## Consequences

- The audit reads App Store Connect on demand (cached for 5 minutes in the UI). Ideas and alerts use only synced data.
- Thresholds (5 places, 30%, 50 page views) are first guesses to tune during dogfooding.
