# Overnight reply drafts

Date: 2026-11-29

## Context

The brief tells the user what to do. The most common task, answering reviews, is work the agent can already draft (ADR 0002). Doing it before the user looks turns the morning into approving instead of writing.

## Decision

- Right after the scheduled brief is written, a deduplicated worker job drafts replies for the brief's top review tasks (unhappy and happy reviews), at most five reviews per task, newest first, honoring the brief's mute and short-review rules.
- Each task's replies become one draft reply plan, built by the same `buildReplyPlan` with every step pinned to its review's source key and draft version. Reviews already in an active plan are left alone.
- Plans are drafts only. Posting still needs the user's approval and goes through the plan engine, apply-time source and version checks, and the audit log. Nothing is posted overnight.
- The job is idempotent per brief: it records which tasks it prepared for that brief's `generatedAt`, so retries and reloads never draft twice. A model failure or the monthly cap stops the job; what was drafted stays, and the error is shown on the card.
- It's on by default with a switch in Settings → General ("Draft replies overnight"). The Today card's draft button runs the same job on demand.

## Consequences

Model usage now happens without a click, bounded by the per-task limit and the existing monthly cap. Drafts linked to a draft plan are locked for editing until the plan is discarded, as today for single-review plans.
