---
'@daybreak/desktop': minor
'@daybreak/contracts': minor
'@daybreak/core': minor
'@daybreak/db': minor
'@daybreak/connector-app-store-connect': minor
---

Search & ASO: see whether a change worked, and Apple's own search popularity.

- **Did it work?** Each listing change, translation, screenshot update or release you applied is compared two weeks before vs the days since: impressions, page views, conversion, downloads and your tracked keyword ranks. It says when it's too early to tell and when two changes overlap. The agent can read it too (`get_change_impact`).
- **Search popularity (optional).** Connect an Apple Ads API user in Settings → Store keys. Apple's 1–5 popularity then shows next to every tracked keyword, from Apple's own weekly data. Daybreak only reads it; it never touches campaigns or spends money. The agent can look up popularity for any term (`get_search_popularity`).
