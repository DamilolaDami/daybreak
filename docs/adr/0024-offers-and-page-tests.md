# Subscription offers and product page tests

Date: 2026-12-06

## Context

Indie developers win subscribers with promo codes (podcast or partner deals), win back lapsed ones with Apple's win-back offers, and test their product page with Product Page Optimization. All three are tedious in App Store Connect: every offer needs a price in each of 175 territories. Apple's documentation pages render client-side, so we built against the App Store Connect OpenAPI spec (4.6.1), downloaded from Apple.

## Decision

- **One plan, three kinds of step.** `propose_offers` drafts offer codes (`asc.offer.code`, plus `asc.offer.oneTimeCodes` when the user wants one-time codes), win-back offers (`asc.offer.winBack`) and product page tests (`asc.ppo.create`). `get_offers` reads what exists first. Nothing is written before approval.
- **Create only.** Existing offer code names and win-back offer ids show as unchanged and are never edited, deactivated or removed. A test that exists only gets its missing treatments.
- **One US price.** Paid offers take a US price; the connector uses Apple's equalized price points for every territory the subscription is sold in. Free trials send territories only.
- **Tests are never started.** Treatments need screenshots, which the user adds in App Store Connect before starting the test. An icon treatment names an alternate icon already in the build.
- **One-time codes stay in App Store Connect.** Daybreak generates the batch but does not download the codes, so they never sit in our database or a chat.
- **Retries are safe.** Each step looks for the name, offer id or same-size batch before creating.

## Consequences

- Win-back prices are sent as inline `winBackOfferPrices` with the offer, modeled on the spec's `WinBackOfferPrice` resource and the way offer code prices are created. This has not been run against a live store yet; if Apple rejects it, the step fails with a store error and nothing else in the plan is affected.
- Editing or ending offers, starting and stopping tests, and Google Play offers are future work.
