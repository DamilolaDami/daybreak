# In-app events, custom product pages and test controls

Date: 2026-12-10

## Context

Three cheap levers on the App Store need no new app version: in-app events (shown in search and on the product page), custom product pages (a second product page for an ad or audience), and product page tests, which ADR 0024 could create but not start. Apple's documentation, read through its JSON pages, shows that screenshot sets for custom product pages and test treatments, and event screenshots and video clips, are deprecated in favour of the App Asset Library and placements. We haven't verified that API yet.

## Decision

- **One plan, four kinds of step.** `get_store_pages` reads events, custom product pages and tests. `propose_store_pages` drafts `asc.event.save`, `asc.cpp.save`, `asc.ppo.state` and `asc.ppo.apply` steps as one plan of kind `store-pages`. Nothing is written before approval.
- **Text and switches only.** Events get their details, schedule and text per locale. Pages get their name, visibility and promotional text per locale. Event images, page screenshots and keywords, and review submission stay in App Store Connect, and the plan says so.
- **Only what is still editable.** Events change only while draft or rejected. A page's text changes only on a version being prepared. The builder refuses anything else before it drafts, and the executor checks again before it writes.
- **New pages copy the live page.** A new custom product page uses the live App Store version as its template, so it starts with the real screenshots. Without a live version, it starts with one locale. New pages stay hidden until App Review approves them.
- **Applying a treatment needs a second confirmation.** It replaces the live page's screenshots, previews and promotional text, so the step is destructive.
- **Retries are safe.** Events and pages are found again by id or name before anything is created, and starting a running test (or stopping a stopped one) does nothing.
- **Promotional text on the default page** stays in the listing plan, which already edits it on the live version.

## Consequences

- None of this has run against a live store yet. Request shapes follow Apple's documentation pages and the doc example for creating a custom product page.
- Event media, page keywords (`searchKeywords` takes `appKeywords` ids we can't create yet), screenshots through the asset library, and submitting for review are future work.
- Changes to the change-impact readout: `store-pages` counts as a plan that changes what people see.
