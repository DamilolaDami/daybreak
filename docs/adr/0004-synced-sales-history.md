# Synced sales history, saved vendor number and sales screens

Date: 2026-11-29

Supersedes the "separate work" list in 0003 (vendor number not saved; no local table, scheduled sync or dashboard).

## Decision

Store Apple's vendor number on the App Store key's existing non-secret metadata (`credentials.meta_json.vendorNumber`). It is set in Settings → Store keys or from the Sales tab, survives re-adding the same key, and is exposed to the renderer only as `vendorNumber` on the credential summary. Agents use it automatically; `ask_user` remains the fallback.

The worker syncs DAILY `SALES/SUMMARY/1_0` reports per key (job `sales.sync`, deduped per key, scheduled every 6 hours and when a vendor number is saved). One vendor-wide report per day is fetched once and summarized per linked app with the existing parser; only each app's validated summary is stored (`sales_days.raw_json`), never the vendor-wide TSV. First sync backfills 90 days, newest first. Published days are never refetched; unpublished recent days are retried after 3 hours, older ones after 24 hours. `unavailable` and never-fetched (`missing`) days stay distinct from zero everywhere. Sync errors are recorded per key (`settings: sales.status.<key>`) and shown, not thrown.

Read paths: `sales.summary` (one app, 7/30/90 days, plus the previous period), `sales.overview` (latest published day across apps, for Today) and the read-only agent tool `get_sales_history`. Totals add bigint micros per currency and never combine currencies. The chart shows one series at a time (no dual axis), uses the `--chart-1` token validated against both surfaces, marks report-less days with a dashed stub, and has hover, keyboard and table access.

## Consequences

Migration 0007 adds `sales_days` (cascade on app delete). No store writes, no new secrets, and nothing leaves the machine beyond the existing Apple reads.
