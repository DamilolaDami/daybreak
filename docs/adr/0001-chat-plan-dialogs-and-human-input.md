# Chat plan review and human input

Date: 2026-11-28

## Decision

Plans open in a wide native Dialog from their chat card. The main sidebar no longer has a Plans route. All plans remain reachable from the chat toolbar and the command palette, and direct plan links open the same dialog. Closing a dialog does not approve, discard, or cancel a plan.

Following Mira's interactive prompt pattern, the read-only `ask_user` MCP tool waits for explicit answers or a skip. It supports one to four questions, optional choices, multi-select, a recommended choice, and written input. Main owns an in-memory interaction broker scoped to a single live turn; typed IPC validates responses and matches request and turn IDs. Question answers never approve plans.

All five plan-proposal tools wait for a terminal plan result. Main reads the worker's persisted plan after `plans.changed` and returns success, partial failure, failure, or discard to the waiting tool. Payloads omit step inputs and raw results. Only the existing worker apply engine may perform approved store writes or record audit rows.

## Lifecycle and tradeoffs

Closing plan review leaves the tool waiting; the chat card can reopen it. Stop cancels human-input waiters and the CLI process group. Applying a previously approved plan remains an independent worker job: stopping the chat does not undo or interrupt store writes. Failed plans can still be retried through the existing engine.

Question requests and decisions appear in saved chat parts. A renderer reload re-queries live questions and the active turn; stale unanswered cards become skipped. Main and worker restarts end pending interactions. A finished-turn event lets a reloaded renderer observe the final reply. The CLI allows up to 30 minutes per tool and 32 minutes per turn, with a longer outer IPC deadline; timed-out or cancelled interactions confer no approval.

No database migration is required. No store connector or approval rule changes.

## Composer presentation

Human questions expand from the existing composer surface, following Mira's embedded prompt UI. One question is shown at a time with progress and Back/Next navigation. Escape minimizes the form without resolving the request or losing its draft; the transcript card and command palette reopen the same composer. Written input and option choices are alternative answer modes. Parallel requests retain independent drafts while the user switches between them. Answered and skipped questions remain compact, read-only transcript records, and their generic tool rows are suppressed to avoid duplicate status.
