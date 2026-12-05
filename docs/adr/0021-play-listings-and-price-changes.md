# Google Play listings, price changes and more reads

Date: 2026-12-05

## Context

Phase 4 of the agent capabilities plan: let the agent see subscription health over time and TestFlight feedback, edit the Google Play listing the way it already edits the App Store one, and change live prices without hurting existing subscribers.

## Decision

- **Reads:**
  - `get_subscription_trends` reads one RevenueCat chart (MRR, revenue, actives, new actives, new trials, trial conversion, churn, refund rate) by day, week or month for the app's project. Incomplete periods are marked.
  - `get_testflight_feedback` reads screenshot and crash submissions with comment, build, device, OS and locale. Tester names and emails are never requested or returned, and comments are fenced as untrusted.
  - Keyword rank history needed nothing new: `get_keyword_ranks` already returns 30 days.
- **Google Play listing:** `propose_play_listing_changes` drafts a `play-listing` plan, one step per field (name 30, short description 80, full description 4000) for one existing language. Each step opens an edit, writes only if the live text still matches the plan's "before", and commits.
- **Price changes are for new subscribers only and always need a second confirmation.**
  - App Store: a new `subscriptionPrice` per territory with `preserveCurrentPrice: true`, optionally from a start date. Other territories get Apple's equalized price.
  - Google Play: the base plan's regional prices are replaced with Google's conversion of the new US price via `subscriptions.patch`, sending the full base plan back so nothing else changes. Existing subscribers stay on their legacy price; Daybreak never calls `migratePrices`.
- **Offer and promo codes are deferred.** Creating them means generating codes Daybreak would then hold and hand out, which needs its own design (where codes live, who sees them, expiry). That gets its own ADR.

## Consequences

A price change replaces hand-picked territory prices with converted ones; the plan says so. The RevenueCat chart parser accepts the two value shapes RevenueCat documents and rejects anything else. All store calls are tested against fakes; the first live use of each should be on a test app.
