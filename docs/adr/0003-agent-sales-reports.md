# Read-only sales reports for chat agents

Date: 2026-11-29

## Decision

Expose `get_sales_metrics` as an on-demand, read-only App Store tool, using the existing connected credential. Apple requires a numeric vendor number, which the agent requests through `ask_user` if it is missing. The tool accepts daily, weekly, monthly and yearly report periods. Vendor numbers are not saved by this feature. Google Play reports, scheduled metric sync, a local metrics table and dashboard views remain separate work.

Use Apple's `SALES / SUMMARY / 1_0` gzip TSV report. Before exposing any results, resolve the selected app's Apple id and SKU using the same credential; filter app rows by Apple id and in-app purchase rows by parent SKU. No other app rows, raw TSV, keys or tokens are returned to the agent. Missing app access fails explicitly. New binary transport is bounded, time limited, uses only GET, and retries only 429/5xx responses with jitter and Retry-After handling.

Validate request periods, headers and matching rows with Zod. Accept decimal amounts with no leading zero, trim surrounding field whitespace, and preserve trailing empty TSV columns. Zero-valued rows may omit their currency; never invent a currency for those rows. Nonzero amounts still require a three-letter currency. Validation errors name the rejected fields and whether they are blank or invalid, without returning report values. Calculate money using bigint decimal arithmetic, returning safe integer micros per ISO currency; never combine currencies. Separate first-time downloads, redownloads, updates, app refunds and net purchase units. Preserve unclassified transaction units without calling them downloads. Proceeds are estimates, not settlements; purchase units do not establish MRR or active subscriber counts. Zero-unit monetary adjustments mark totals incomplete rather than implying an exact total. Unsupported fractional units, overflow and malformed reports fail explicitly. A missing report returns unavailable with null metrics, not zero.

This adds no store write, approval, IPC channel, renderer I/O or database migration. Tool wording and the agent playbook cover missing reports, currencies and reporting limitations. Tests use MSW with a synthetic gzipped report and exercise app isolation, refunds, validation, missing data and access failures.

## References

- [Apple sales reports endpoint](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-salesreports)
- [Summary report fields](https://developer.apple.com/help/app-store-connect/reference/reporting/summary-sales-report/)
- [Product type identifiers](https://developer.apple.com/help/app-store-connect/reference/reporting/product-type-identifiers)
