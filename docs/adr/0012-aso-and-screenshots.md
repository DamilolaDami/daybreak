# ASO assistant and screenshot manager

Date: 2026-11-29

## Context

When downloads moved, the agent could only see downloads. It said so itself: no impressions, no product page views, no traffic sources, no keyword ranks, so it couldn't tell a visibility problem from a conversion problem. Screenshots, the biggest lever on conversion, could only be changed in App Store Connect.

## Decision

**Funnel data from Apple's Analytics Reports API.**
- Apple only produces analytics after an ONGOING report request exists. Creating one is a write to App Store Connect (Admin role), so it's a one-step plan (`asc.analytics.enable`) drafted from the Search & ASO tab and approved like any other. It's idempotent: an active request means nothing to do.
- A worker job (`aso.sync`, every 6 hours per app) lists the "App Store Discovery and Engagement" report's daily instances (Standard preferred over Detailed), downloads each new instance's pre-signed segments (no Authorization header, MD5 checked, gzip detected by magic bytes), and sums them per day and Source Type: impressions, product page views (Page Type "Product page") and Get taps (Engagement Type "Get"). Rows go to `store_funnel_days`, one row per app, day and source, with the summed source rows kept in `raw_json`. Processed instance dates are remembered so each report is read once.
- The delimiter and column order aren't documented, so the parser reads the header and finds columns by name.

**Keyword ranks from public App Store search.** The iTunes Search API (no key) returns what a customer sees. Up to 25 tracked terms per app, one storefront per app, checked once a day with ~3 seconds between calls (Apple allows about 20 a minute). Each day's rank (null = not in the top 200) and the top 10 results go to `keyword_ranks`. Apple publishes no search volume, so Daybreak shows none and the agent is told never to invent it.

**Agent tools** (read-only): `get_store_funnel`, `get_keyword_ranks`, `search_app_store` and `compare_listings`. Competitor descriptions are returned inside an `untrustedText` field. Keyword and text changes still go through `propose_listing_changes`.

**Screenshot manager** is a dialog opened from the Preview section of the App Store page, not a tab.
- Files are picked with a native dialog in main, checked (PNG or JPEG, at most 10 MB, pixel size read from the header), and copied into `userData/screenshot-staging/<sha256>`. The renderer only gets metadata and a `daybreak-img://staged/<sha256>` preview URL.
- The user arranges a set (add, remove, reorder by drag or arrow buttons), and main re-reads App Store Connect and drafts a plan: deletes (destructive, each needs a tick), uploads, then one reorder step only if the result isn't already in order.
- Executors are idempotent and stale-safe. An upload is skipped if the set already has a file with that MD5, and the worker re-hashes the staged file (SHA-256 must equal its name) before uploading. A reorder refers to new files by checksum and keeps anything added in App Store Connect since. A delete treats 404 as done.
- Pixel sizes are checked against a table of known slots and shown as a warning, not a block, because Apple's accepted sizes change with new devices.

## Consequences

- Migration 0010 adds `store_funnel_days` and `keyword_ranks`.
- The first funnel data appears 1–2 days after the analytics plan is applied. Only Admin keys can turn analytics on; Sales and Reports keys can read once it's on.
- Staged screenshots stay in `userData/screenshot-staging` after upload; there is no cleanup yet.
- Screenshot sizes and the Analytics report columns are checked against Apple's docs as of today. Both should be verified against real responses during dogfooding.
