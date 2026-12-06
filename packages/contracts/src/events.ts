import { ChatCardSchema } from './chat-presentation';
import { z } from 'zod';
import { AskUserRequestSchema, AskUserResponseSchema } from './interaction';
import { StoreTransitionSchema } from './store-status';
import { MemoryProposalSchema } from './memory';
import { CommandRunViewSchema } from './app-command';

/** What one streamed agent turn reports while it runs. */
export const AgentStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), delta: z.string(), block: z.boolean() }),
  z.object({
    type: z.literal('tool'),
    id: z.string(),
    name: z.string(),
    status: z.enum(['running', 'done', 'error']),
    input: z.unknown().optional(),
    output: z.string().optional(),
  }),
]);
export type AgentStreamEvent = z.infer<typeof AgentStreamEventSchema>;

/**
 * An app the agent proposes. Shown to the user as a card; nothing is created
 * until they confirm it in the add-app wizard, which re-verifies every key.
 */
export const AppProposalSchema = z.object({
  id: z.string(),
  name: z.string(),
  appStore: z
    .object({
      credentialId: z.string(),
      credentialLabel: z.string(),
      ascAppId: z.string().nullable(),
      ascAppName: z.string().nullable(),
      bundleId: z.string().nullable(),
    })
    .nullable(),
  googlePlay: z
    .object({
      credentialId: z.string().nullable(),
      credentialLabel: z.string().nullable(),
      packageName: z.string(),
    })
    .nullable(),
  repoPath: z.string().nullable(),
  note: z.string().nullable(),
});
export type AppProposal = z.infer<typeof AppProposalSchema>;

/** Show the user a screen in the main window. */
export const UiNavigateSchema = z.object({
  type: z.literal('ui.navigate'),
  view: z.enum(['brief', 'reviews', 'crashes', 'aso', 'plans', 'app', 'settings', 'recap']),
  appId: z.string().optional(),
  tab: z
    .enum(['overview', 'builds', 'sales', 'aso', 'impact', 'reviews', 'subscriptions'])
    .optional(),
  planId: z.string().optional(),
});
export type UiNavigate = z.infer<typeof UiNavigateSchema>;

/** Events pushed main → renderer on the single `app:event` channel. */
export const AppEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('worker.ready') }),
  z.object({ type: z.literal('apps.changed') }),
  z.object({ type: z.literal('reviews.changed'), reviewId: z.string().uuid().optional() }),
  z.object({ type: z.literal('reviews.syncing'), appId: z.string().uuid() }),
  z.object({ type: z.literal('sales.syncing'), credentialId: z.string() }),
  /** A brief was written. `notify` is set for the scheduled morning one. */
  z.object({
    type: z.literal('brief.ready'),
    headline: z.string(),
    needs: z.number().int(),
    notify: z.boolean(),
  }),
  z.object({
    type: z.literal('brief.prepared'),
    plans: z.number().int(),
    error: z.string().nullable(),
  }),
  z.object({
    type: z.literal('crashes.synced'),
    credentialId: z.string(),
    /** Issues newly spiking or first seen in this sync, for a notification. */
    alerts: z
      .array(
        z.object({
          appId: z.string(),
          issueId: z.string(),
          title: z.string(),
          signal: z.enum(['spike', 'new', 'regressed']),
        }),
      )
      .max(20),
    failed: z.boolean(),
  }),
  z.object({
    type: z.literal('sales.synced'),
    credentialId: z.string(),
    fetched: z.number().int(),
    failed: z.boolean(),
  }),
  z.object({
    type: z.literal('reviews.synced'),
    appId: z.string().uuid(),
    added: z.number(),
    failed: z.boolean(),
  }),
  z.object({ type: z.literal('agent.stream'), turnId: z.string(), event: AgentStreamEventSchema }),
  z.object({ type: z.literal('agent.proposal'), proposal: AppProposalSchema }),
  z.object({ type: z.literal('agent.memoryProposal'), proposal: MemoryProposalSchema }),
  z.object({
    type: z.literal('agent.finished'),
    cancelled: z.boolean().optional(),
    turnId: z.string(),
    sessionId: z.string().nullable(),
    text: z.string(),
    error: z.string().nullable(),
  }),
  z.object({
    type: z.literal('agent.presentation'),
    turnId: z.string().min(1).max(64),
    card: ChatCardSchema,
  }),
  z.object({ type: z.literal('agent.question'), request: AskUserRequestSchema }),
  z.object({ type: z.literal('agent.answered'), response: AskUserResponseSchema }),
  /** The agent drafted a plan; shown in chat as a card that opens it. */
  z.object({
    type: z.literal('agent.planProposal'),
    turnId: z.string(),
    plan: z.object({ id: z.string(), title: z.string(), appName: z.string(), summary: z.string() }),
  }),
  z.object({ type: z.literal('plans.changed'), planId: z.string() }),
  /** A command the agent asked to run: waiting, running or finished (ADR 0022). */
  z.object({ type: z.literal('agent.command'), run: CommandRunViewSchema }),
  /** A scheduled prompt ran unattended; any changes it proposed are draft plans. */
  z.object({
    type: z.literal('schedule.finished'),
    scheduleId: z.string(),
    prompt: z.string().max(200),
    status: z.enum(['drafted', 'nothing', 'failed']),
    planIds: z.array(z.string()).max(20),
  }),
  /** A staged release looks worse than the last one; a pause/halt plan was drafted. */
  z.object({
    type: z.literal('rollout.alarm'),
    appId: z.string(),
    planId: z.string(),
    store: z.enum(['app_store', 'google_play']),
    reason: z.string().max(400),
  }),
  /** Live output of a running command, in order. Not saved. */
  z.object({
    type: z.literal('commands.output'),
    runId: z.string().min(1).max(64),
    chunk: z.string().max(16_384),
  }),
  /** App Store analytics or keyword ranks were refreshed for an app. */
  z.object({ type: z.literal('aso.synced'), appId: z.string(), failed: z.boolean() }),
  /** App Store Connect moved a build or version on (seen by the status watcher). */
  z.object({
    type: z.literal('store.changed'),
    transition: StoreTransitionSchema,
    /** The release plan drafted for a processed build, if one was. */
    planId: z.string().nullable(),
  }),
  /** The Friday recap was written. `notify` is set for the scheduled one. */
  z.object({ type: z.literal('recap.ready'), headline: z.string(), notify: z.boolean() }),
  /** The agent asked to show the user a screen. */
  UiNavigateSchema,
]);
export type AppEvent = z.infer<typeof AppEventSchema>;
