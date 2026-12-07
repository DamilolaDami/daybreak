# Change impact on the ASO tab, and Apple Ads search popularity

Date: 2026-12-07

## Context

The ASO research (December 2026) found two gaps against paid ASO tools.

- Daybreak applies listing and release changes through plans, and it stores the App Store funnel and daily keyword ranks. It never said whether a change helped. Users had to compare the chart by eye.
- Tracked keywords had a rank but no sense of how often people search for them. Third-party "volume" scores are estimates, and scraping App Store search is against Apple's terms. Apple now publishes its own numbers: the Apple Ads Platform API has `POST /v1/insights/apps/search-term-popularity/query` (checked against Apple's documentation on 2026-12-07). It returns the top 500 terms per country and genre each week, with a 1–5 popularity and a 1–100 score. The old Campaign Management API v5 shuts down on 2027-01-26, so v5 is not an option.

## Decision

### Did it work? (`aso.impact`)

- A worker channel reads the changes applied in the last 90 days (`appliedChanges`, from the audit log). It keeps the kinds that change what people see in search or on the product page: `listing`, `localization`, `screenshots`, `app-info`, `release`, `ship`. Undos are left out.
- For each change, `changeImpact` in `core` compares the 14 days before with up to 14 days after. The day of the change counts for neither side. It compares:
  - impressions a day
  - the page view rate
  - conversion (Get taps / page views)
  - Get taps a day
  - tracked keyword ranks: the latest check in the week before vs the latest check since
- The verdict follows Get taps, or conversion when Get taps can't be compared:
  - under 10% either way is "flat"
  - fewer than 7 days of reports after the change is "too early"
  - no reports at all is "no data"
- It is a before/after reading, not a test. The UI says "since", never "because". It flags when another change lands in the same window. It also notes that name, subtitle and keyword edits only show once a version goes live.

### Apple Ads popularity (optional, `apple_ads` credential)

- **New credential kind `apple_ads`.** The user creates an API user in Apple Ads and makes a P-256 key with Apple's `openssl` command. They upload the public key there, then give Daybreak the client ID, team ID and key ID (not secrets, typed in a form), plus the private key `.pem`. The `.pem` is picked with the native file dialog in main (`credentials.pickFile` kind `apple_ads_pem`), never pasted.
- **Verified before saving.** Main signs an ES256 client secret, swaps it for an access token, and lists ad accounts (`GET /v1/acls`). Only then does the key go to the `safeStorage` secret file. It is stored as a JWK, so signing never re-parses ASN.1. SQLite gets the IDs and the chosen ad account. The first account the key can see is used.
- **Read-only.** The connector only reads ad accounts and popularity. It never creates, edits or spends on campaigns. Daybreak has no plan steps for Apple Ads.
- **Runs in main.** `aso.popularity` signs with the secret, so it runs in main like `sentry.projects` and `aso.insights`. It is one request per storefront and set of terms, cached in memory for 6 hours, since Apple publishes weekly. It returns `connected: false` when there's no key, so the UI can offer the optional setup. The UI must never require it.
- **Honest gaps.** Apple only lists a term that makes a genre's top 500 (at least 500 searches and 10 impressions a week). A term missing from the reply is shown as "below Apple's top 500", never as zero.
- **The connector lives in `connector-app-store-connect`.** It is Apple, it uses the same ES256 signing (`jose`), and a new package would only add wiring.

## Consequences

- Users get a plain answer to "did my keyword edit help?" without leaving Daybreak, and every number comes from their own data.
- Popularity needs an Apple Ads account with an API user. Apple's docs don't say whether an account that has never spent can call the insights endpoint. If Apple refuses, the error is shown and nothing else breaks.
- Google Play still has no search popularity. Play Console exposes none through an API.
