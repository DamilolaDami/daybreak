# Review analysis and inbox reply workflow

Date: 2026-11-29

## Decision

The worker owns classification, translation, local reply drafts and review ignore/restore decisions. Core use cases depend on LanguageModelPort and a review-work port. Structured model results are validated before persistence. The initial adapter uses a selected signed-in Claude Code or Codex subscription, in a dedicated empty workspace with user MCP configuration excluded. API-provider settings remain the next model-integration milestone.

A separate review_work row stores analysis and a versioned draft against a source key derived from the review id, edit timestamp, rating, title and body. A synced reviewer edit invalidates old analysis and drafts. Saving checks both source key and draft version, so concurrent editors and slow model responses cannot overwrite newer text. Active draft/approved/running reply plans lock editing and skipping. Failed plans can be superseded; their retries fail the source/version/plan-id checks before reaching a connector.

Reply generation receives the developer's saved style guidance and up to five posted, user-approved replies from the same app. Reviews, preferences and examples remain delimited data and cannot grant write authority. Store character limits apply to generated and manually edited text. Skipping is a local decision, never automatic deletion or a store write.

Review & post creates or reuses a draft reply plan and opens the shared plan dialog. Existing approval, worker apply, connector no-overwrite checks and per-step audit logging remain the only posting path. Neither analysis nor drafting invokes that path. The source check protects synced review revisions; an edit made on the store after the latest sync is not currently detectable before posting.

## Scheduling and migration

After store sync, a deduplicated worker job analyzes reviews with no current classification, in batches of twenty. Completed batches enqueue the next batch. Users can disable automatic processing, select the agent and translation language, and explicitly retry from the inbox. Changing translation language invalidates cached analysis. Disabling automatic analysis is checked between reviews. Errors pause the job and remain visible in the inbox. Each successful model call records subscription token usage at zero per-token cost, and the existing monthly cap is checked before calls begin.

Migration 0006 adds review_work without altering existing review or reply rows. The existing database opener backs up an on-disk database before applying forward-only migrations.
