import { z } from 'zod';
import { TestCommandSchema } from './test-command';

/**
 * Commands the agent may run for an app (ADR 0022). `auto` runs as soon as
 * the agent asks; `ask` (and anything not on the list) becomes a one-step
 * plan the user approves. Only the user adds or changes them.
 */
export const CommandModeSchema = z.enum(['auto', 'ask']);
export type CommandMode = z.infer<typeof CommandModeSchema>;

/** What a command is: argv, folder and limit, validated like the test command. */
export const CommandSpecSchema = TestCommandSchema;
export type CommandSpec = z.infer<typeof CommandSpecSchema>;

export const AppCommandDraftSchema = CommandSpecSchema.extend({
  label: z.string().trim().min(1, 'Name the command').max(60),
  mode: CommandModeSchema,
});
export type AppCommandDraft = z.infer<typeof AppCommandDraftSchema>;

export const AppCommandSchema = AppCommandDraftSchema.extend({
  id: z.string().uuid(),
  appId: z.string().uuid(),
  updatedAt: z.number().int(),
});
export type AppCommand = z.infer<typeof AppCommandSchema>;

/** A command Daybreak found in the repo, offered for the user to add. */
export const CommandSuggestionSchema = AppCommandDraftSchema.extend({
  /** Why it was suggested: "pubspec.yaml", "fastlane/Fastfile". */
  source: z.string().max(120),
});
export type CommandSuggestion = z.infer<typeof CommandSuggestionSchema>;

/** The outcome of one run. `tail` is the last lines of combined output. */
export const CommandResultSchema = z.object({
  exitCode: z.number().int().nullable(),
  timedOut: z.boolean(),
  stopped: z.boolean(),
  durationMs: z.number().int().nonnegative(),
  tail: z.string().max(70_000),
});
export type CommandResult = z.infer<typeof CommandResultSchema>;

export const CommandRunStatusSchema = z.enum([
  /** Waiting for the user on the chat card (an `ask` run). */
  'waiting',
  'running',
  'passed',
  'failed',
  'stopped',
  'declined',
]);
export type CommandRunStatus = z.infer<typeof CommandRunStatusSchema>;

/** One run as the chat card shows it. Updated by `agent.command` events. */
export const CommandRunViewSchema = z.object({
  /** The run id; for a plan run this is the plan step id. */
  id: z.string().min(1).max(64),
  turnId: z.string().min(1).max(64),
  appId: z.string().uuid(),
  appName: z.string().max(200),
  label: z.string().max(60).nullable(),
  argv: z.array(z.string()).min(1),
  cwd: z.string(),
  timeoutMinutes: z.number().int(),
  /** The agent's reason, shown as untrusted text. */
  reason: z.string().max(300),
  /** The one-step plan for an `ask` run; null when it ran from the list. */
  planId: z.string().uuid().nullable(),
  status: CommandRunStatusSchema,
  result: CommandResultSchema.nullable(),
});
export type CommandRunView = z.infer<typeof CommandRunViewSchema>;

/** Step kind of a one-step command plan. */
export const COMMAND_STEP = 'repo.command.run';

/** The status a finished run shows. */
export const commandStatus = (r: CommandResult): CommandRunStatus =>
  r.stopped ? 'stopped' : !r.timedOut && r.exitCode === 0 ? 'passed' : 'failed';

/** The same command: argv and folder match exactly. */
export const sameCommand = (a: CommandSpec, b: CommandSpec) =>
  a.cwd === b.cwd && a.argv.length === b.argv.length && a.argv.every((x, i) => x === b.argv[i]);

export const appCommandContract = {
  /** The app's command list and what its repo suggests adding. */
  'apps.commands': {
    input: z.object({ appId: z.string().uuid() }),
    output: z.object({
      commands: z.array(AppCommandSchema),
      suggestions: z.array(CommandSuggestionSchema),
    }),
  },
  /** Add or change one command. Only the user does this. */
  'apps.saveCommand': {
    input: z.object({
      appId: z.string().uuid(),
      id: z.string().uuid().nullable(),
      command: AppCommandDraftSchema,
    }),
    output: AppCommandSchema,
  },
  'apps.removeCommand': {
    input: z.object({ appId: z.string().uuid(), id: z.string().uuid() }),
    output: z.object({ ok: z.literal(true) }),
  },
  /** Stop a running command from its chat card. */
  'commands.stop': {
    input: z.object({ runId: z.string().min(1).max(64) }),
    output: z.object({ stopped: z.boolean() }),
  },
} as const;
