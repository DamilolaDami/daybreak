---
"@daybreak/desktop": minor
---

Crash fixes check themselves. Before proposing a fix branch, the agent applies the change to a fresh copy of your latest commit and runs your allowed checks or test command on it, revises the fix if it broke something, and tells you what passed.
