---
"@daybreak/desktop": minor
---

Fix branches can now run your tests before committing. Set a test command per app in Settings → Apps → Tests (for example `flutter test`); when the agent drafts a fix, the plan runs it in the fix branch's own folder, with a time limit, and commits only if it passes. Fixes can also add files, such as a regression test, and delete files, which asks you to confirm twice.
