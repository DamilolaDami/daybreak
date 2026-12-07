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

/**
 * Variables a listed command runs with (ADR 0025), e.g. FLUTTER_ENV=ci. Only
 * commands on the user's list carry them; names that would change how the
 * program is found or loaded are refused. Stored as plain text: no secrets.
 */
const BLOCKED_ENV =
  /^(PATH|HOME|USER|LOGNAME|SHELL|TMPDIR|NODE_OPTIONS|BASH_ENV|ENV|IFS|LD_.*|DYLD_.*|GIT_.*|DAYBREAK_.*|ELECTRON_.*)$/;
export const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
export const CommandEnvSchema = z
  .record(z.string(), z.string().max(500, 'Keep each value under 500 characters'))
  .superRefine((env, ctx) => {
    const names = Object.keys(env);
    if (names.length > 20) ctx.addIssue({ code: 'custom', message: 'Up to 20 variables' });
    for (const n of names) {
      if (!ENV_NAME.test(n))
        ctx.addIssue({ code: 'custom', message: `“${n}” isn’t a valid variable name` });
      else if (BLOCKED_ENV.test(n.toUpperCase()))
        ctx.addIssue({ code: 'custom', message: `${n} can’t be set here` });
    }
  });
export type CommandEnv = z.infer<typeof CommandEnvSchema>;

/** "KEY=value" lines to variables, and back. Blank lines are skipped. */
export function parseEnvLines(text: string): CommandEnv {
  const env: CommandEnv = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const eq = line.indexOf('=');
    env[eq < 0 ? line : line.slice(0, eq).trim()] = eq < 0 ? '' : line.slice(eq + 1);
  }
  return env;
}
export const envLines = (env: CommandEnv) =>
  Object.entries(env)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

export const AppCommandDraftSchema = CommandSpecSchema.extend({
  label: z.string().trim().min(1, 'Name the command').max(60),
  mode: CommandModeSchema,
  env: CommandEnvSchema.default({}),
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
  /** Files the command changed, for a run that keeps its changes (ADR 0025). */
  changedFiles: z.array(z.string().max(500)).max(1000).optional(),
});

/**
 * How a run treats files (ADR 0025). withUncommitted copies the user's
 * uncommitted changes and new files into the copy first; keepChanges collects
 * what the command changed so it can be proposed as a branch. Not both: a
 * branch is cut from a commit, which the uncommitted work isn't part of.
 */
export const RunOptionsSchema = z
  .object({
    withUncommitted: z.boolean().default(false),
    keepChanges: z.boolean().default(false),
  })
  .refine((o) => !(o.withUncommitted && o.keepChanges), {
    message:
      'A run can include uncommitted changes or keep its own changes, not both. Commit first, or run it on the latest commit.',
  });
export type RunOptions = z.infer<typeof RunOptionsSchema>;

/** Input of a one-step command plan: the command and how it treats files. */
export const CommandStepSchema = CommandSpecSchema.extend({
  withUncommitted: z.boolean().default(false),
  keepChanges: z.boolean().default(false),
});
export type CommandStep = z.infer<typeof CommandStepSchema>;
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
  withUncommitted: z.boolean().default(false),
  keepChanges: z.boolean().default(false),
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
