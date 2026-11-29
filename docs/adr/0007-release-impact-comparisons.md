# 0007: Evidence-first release impact

Release impact is a read-only deterministic comparison in a dedicated app tab and the get_release_impact agent tool. It uses the worker's saved daily reports and synced review rows. The user supplies the release date, optional version label and simultaneous changes; upload timestamps and draft-version dates must never stand in for actual release dates. These inputs are not written to stores or repositories.

Compare equal 7, 14 or 28-day periods: the N days before release and N days starting on release day. Whole weeks align weekday mix. Today and future reports do not count as closed days. Show observed coverage and totals, but withhold deltas and percentages until every daily report in both windows is available. Zero and negative baselines have no percentage; currencies remain separate, proceeds are estimates, and unquantified adjustments suppress monetary comparisons. Google Play contributes installs, not revenue.

Review counts cover all locally synced rows in each UTC date window and show at most five low-rated examples. They are not complete store rating counts and may describe older versions. Review bodies and version labels remain untrusted data.

Reported pricing, screenshot, listing, advertising and paywall changes generate hypotheses and evidence-gathering suggestions, never causal claims or automatic write plans. Limitations explicitly identify missing acquisition/conversion, campaign and crash evidence, phased-rollout ambiguity, reporting delays, small counts and other releases. The agent may investigate through normal read tools; any later write still requires the existing approved-plan engine.

No new tables, migration, credentials or remote endpoints are needed. Both the UI and MCP tool share one validated worker read path and core use case. Fresh sync events invalidate comparisons.
