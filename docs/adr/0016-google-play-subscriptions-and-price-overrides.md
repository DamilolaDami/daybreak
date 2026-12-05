# Google Play subscriptions and per-territory price overrides

Date: 2026-12-05

## Context

Store setup was the paid beta's headline feature, but it only created subscriptions in App Store Connect, and every territory got Apple's equalized price. The spec promises setup "in both stores" and "price points per territory using store equalization, with manual overrides".

## Decision

- **One proposal, both stores.** `SubscriptionSetup` gains `stores` (default `['app_store']`, so existing callers are unchanged). `propose_subscription_setup` builds one `store-setup` plan with App Store steps (`asc.*`) and Google Play steps (`play.*`), each grouped under its store.
- **Play model.** Play has no subscription groups. Each proposed subscription becomes one Play subscription (same product id, which must be lowercase) with one auto-renewing base plan named after its period (`monthly`, `yearly`, …). Steps: create (draft), activate, and an optional `free-trial` offer for people who never had the subscription.
- **Play prices.** At apply time Google's `pricing:convertRegionPrices` converts the US price for every region; `otherRegionsConfig` covers regions Google adds later. Money stays as `units` + `nanos` strings and integers, never floats.
- **Overrides.** Each subscription may carry `priceOverrides.appStore` (alpha-3 territories, must be an Apple price point there) and `priceOverrides.googlePlay` (alpha-2 regions, in the region's currency). The stores use different country codes, so each list uses its store's code instead of a mapping table. Overrides are checked before any write.
- **Never overwrite.** Like the App Store side, every write is an ensure. An existing Play subscription without the planned base plan is refused at draft time; existing prices are never changed.

## Consequences

The Store setup screen still shows only the App Store catalog; the agent reads Play through `get_play_subscriptions`. Google requires an uploaded build with the billing permission before subscriptions can be created; that error is passed through from Play. Overrides apply only when a price is first set; changing a live price stays manual.
