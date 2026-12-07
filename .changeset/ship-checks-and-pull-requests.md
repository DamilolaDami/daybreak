---
'@daybreak/desktop': minor
'@daybreak/agent': minor
'@daybreak/contracts': minor
'@daybreak/connector-app-store-connect': minor
'@daybreak/connector-google-play': minor
---

Ship, check and share:

- Ask the agent to ship a release: one plan builds, uploads, waits for Apple, attaches the build, sets What’s New and submits for review. On Google Play it uploads, then releases to a share of users.
- “Ready for review” now checks text length in every language, empty fields in other languages, subscriptions missing metadata, empty permission prompts and the privacy manifest in your code.
- Ask the agent to open a pull request for a Daybreak fix branch. It pushes with your own git (never forced) and opens it with your GitHub CLI login, after you approve.
