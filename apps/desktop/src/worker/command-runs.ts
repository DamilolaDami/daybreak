import { z } from 'zod';
import {
  BuildUploadStepSchema,
  CommandSpecSchema,
  CommandStepSchema,
  contract,
  RunOptionsSchema,
  sameCommand,
  type App,
  type AppEvent,
  type CommandEnv,
  type CommandResult,
  type CommandSpec,
  type CommandSuggestion,
  type RunOptions,
} from '@daybreak/contracts';
import { appError, type AuditLog } from '@daybreak/core';
import type { AppCommandRepo } from '@daybreak/db';
import { prepareChecksWorktree } from './checks-worktree';
import { makeExec } from './command-exec';
import { commandListHandlers } from './command-list';
import type { runTests } from './test-runner';
import { applyFixToWorktree, FixChangesSchema } from './fix-check';
import { copyIgnoredFiles, findArtifact, removeFiles, requireCommit } from './build-artifact';
import { collectChanges, overlayUncommitted } from './worktree-changes';

/**
 * Runs the commands the agent asks for (ADR 0022), one at a time per app, in
 * the app's checks worktree. Output streams to the chat card in small
 * batches; results are kept briefly so main can hand the agent the full tail.
 */
const KEEP_RESULTS = 20;

export interface CommandRunDeps {
  app(id: string): App | null;
  commands: AppCommandRepo;
  audit: AuditLog;
  worktreeRoot: string | undefined;
  env(): Promise<Record<string, string>>;
  emit(e: AppEvent): void;
  run?: typeof runTests;
  prepare?: typeof prepareChecksWorktree;
  suggest?: (repo: string) => Promise<CommandSuggestion[]>;
  overlay?: typeof overlayUncommitted;
  collect?: typeof collectChanges;
  /** The app's fix-branch test command (ADR 0020), which a fix check may also run. */
  testCommand?: (appId: string) => CommandSpec | null;
}

export function makeCommandRuns(deps: CommandRunDeps) {
  const active = new Map<string, AbortController>();
  const results = new Map<string, CommandResult>();
  /** What a keepChanges run changed, until the agent proposes it (ADR 0025). */
  const changes = new Map<
    string,
    { appId: string; argv: string[]; baseSha: string; files: string[]; patch: string }
  >();
  const queues = new Map<string, Promise<unknown>>();

  const repoOf = (appId: string) => {
    const app = deps.app(appId);
    if (!app) throw appError('NOT_FOUND', 'This app is no longer in Daybreak.');
    if (!app.repoPath)
      throw appError(
        'INVALID_INPUT',
        `${app.name} has no linked code folder. Link one from the app’s ⋯ menu → Link code folder.`,
      );
    return app.repoPath;
  };

  /** One run at a time per app: they share the checks worktree. */
  function serial<T>(appId: string, job: () => Promise<T>): Promise<T> {
    const next = (queues.get(appId) ?? Promise.resolve()).then(job, job);
    queues.set(
      appId,
      next.catch(() => undefined),
    );
    return next;
  }

  const exec = makeExec({
    emit: deps.emit,
    env: deps.env,
    active,
    results,
    ...(deps.run ? { run: deps.run } : {}),
  });

  /** A fresh checks worktree at HEAD for `job`, one job per app at a time. */
  const inWorktree = <T>(
    appId: string,
    job: (root: string) => Promise<T>,
    withUncommitted = false,
  ) => {
    const repo = repoOf(appId);
    return serial(appId, async () => {
      const root = await (deps.prepare ?? prepareChecksWorktree)(repo, deps.worktreeRoot, appId);
      if (withUncommitted) await (deps.overlay ?? overlayUncommitted)(repo, root);
      return job(root);
    });
  };

  const run = (
    appId: string,
    runId: string,
    raw: CommandSpec,
    rawOpts: Partial<RunOptions> = {},
    env: CommandEnv = {},
  ) => {
    const spec = CommandSpecSchema.parse(raw);
    const opts = RunOptionsSchema.parse(rawOpts);
    return inWorktree(
      appId,
      async (root) => {
        const result = await exec(root, runId, spec, env);
        if (!opts.keepChanges || result.stopped) return result;
        const found = await (deps.collect ?? collectChanges)(root);
        if (found.files.length) {
          changes.set(runId, { appId, argv: spec.argv, ...found });
          if (changes.size > KEEP_RESULTS) changes.delete(changes.keys().next().value ?? '');
        }
        const withFiles = { ...result, changedFiles: found.files.slice(0, 1000) };
        results.set(runId, withFiles);
        return withFiles;
      },
      opts.withUncommitted,
    );
  };
  /** The user's variables for a command on the list (never from the agent's input). */
  const envOf = (appId: string, spec: CommandSpec) =>
    deps.commands.list(appId).find((c) => sameCommand(c, spec))?.env ?? {};

  const failed = (r: CommandResult) => r.stopped || r.timedOut || r.exitCode !== 0;
  const last = (r: CommandResult, n: number) => r.tail.split('\n').slice(-n).join('\n');

  return {
    run,
    stop(runId: string) {
      const ctrl = active.get(runId);
      ctrl?.abort();
      return !!ctrl;
    },
    stopAll() {
      for (const ctrl of active.values()) ctrl.abort();
    },
    result: (runId: string) => results.get(runId) ?? null,
    /** A keepChanges run's patch, for the app it ran in. */
    changes: (appId: string, runId: string) => {
      const c = changes.get(runId);
      return c && c.appId === appId ? c : null;
    },

    /** A listed "Runs without asking" command. The worker checks the list itself. */
    async runListed(raw: unknown) {
      const q = z
        .object({
          appId: z.string().uuid(),
          runId: z.string().min(1).max(64),
          command: CommandSpecSchema,
          options: RunOptionsSchema.default({ withUncommitted: false, keepChanges: false }),
        })
        .parse(raw);
      const listed = deps.commands
        .list(q.appId)
        .find((c) => c.mode === 'auto' && sameCommand(c, q.command));
      if (!listed)
        throw appError('FORBIDDEN', 'That command isn’t on this app’s “Runs without asking” list.');
      const spec = { argv: listed.argv, cwd: listed.cwd, timeoutMinutes: listed.timeoutMinutes };
      const result = await run(q.appId, q.runId, spec, q.options, listed.env);
      deps.audit.append({
        actor: 'agent',
        action: 'command.run',
        target: `${q.appId}/${listed.id}`,
        payload: { ...spec, ...q.options },
        result: {
          exitCode: result.exitCode,
          timedOut: result.timedOut,
          stopped: result.stopped,
          durationMs: result.durationMs,
        },
      });
      return result;
    },

    /**
     * Apply a drafted crash fix to the checks worktree and run the user's
     * checks on it: only "Runs without asking" commands or the test command.
     */
    async checkFix(raw: unknown) {
      const q = z
        .object({
          appId: z.string().uuid(),
          runIds: z.array(z.string().min(1).max(64)).min(1).max(2),
          fix: FixChangesSchema,
          commands: z.array(CommandSpecSchema).min(1).max(2),
        })
        .parse(raw);
      if (q.runIds.length !== q.commands.length)
        throw appError('INVALID_INPUT', 'One run id per command.');
      const listed = deps.commands.list(q.appId).filter((c) => c.mode === 'auto');
      const test = deps.testCommand?.(q.appId) ?? null;
      const specs = q.commands.map((c) => {
        const hit =
          listed.find((l) => sameCommand(l, c)) ?? (test && sameCommand(test, c) ? test : null);
        if (!hit)
          throw appError(
            'FORBIDDEN',
            `“${c.argv.join(' ')}” isn’t an allowed check. Use a “Runs without asking” command or the test command.`,
          );
        // The whole check has to fit in one agent tool call (about 30 minutes).
        return { argv: hit.argv, cwd: hit.cwd, timeoutMinutes: Math.min(hit.timeoutMinutes, 15) };
      });
      return inWorktree(q.appId, async (root) => {
        const changed = await applyFixToWorktree(root, q.fix);
        const out: { command: string[]; result: CommandResult }[] = [];
        for (const [i, spec] of specs.entries()) {
          const result = await exec(root, q.runIds[i] ?? '', spec, envOf(q.appId, spec));
          out.push({ command: spec.argv, result });
          if (result.stopped) break;
        }
        deps.audit.append({
          actor: 'agent',
          action: 'command.checkFix',
          target: q.appId,
          payload: { changed, commands: specs.map((s) => s.argv) },
          result: out.map((o) => ({ exitCode: o.result.exitCode, timedOut: o.result.timedOut })),
        });
        return { changed, runs: out };
      });
    },

    /**
     * Build for a store and hand the file to `upload` (ADR 0023): a clean copy
     * of the approved commit, the user's ignored signing files copied in for
     * the build only, output streamed under `runId`.
     */
    async buildAndUpload(
      appId: string,
      runId: string,
      raw: unknown,
      upload: (file: string, signal: AbortSignal) => Promise<{ uploaded: boolean; note: string }>,
    ) {
      const step = BuildUploadStepSchema.parse(raw);
      const repo = repoOf(appId);
      return inWorktree(appId, async (root) => {
        await requireCommit(root, step.commit);
        const copied = await copyIgnoredFiles(repo, root, step.build.copyFiles);
        try {
          const r = await exec(root, runId, step.build, envOf(appId, step.build));
          if (failed(r))
            throw appError(
              'COMMAND_FAILED',
              `The build ${r.stopped ? 'was stopped' : r.timedOut ? `didn’t finish within ${step.build.timeoutMinutes} minutes` : `exited with code ${r.exitCode ?? 'none'}`}. Nothing was uploaded.\n${last(r, 15)}`,
            );
          const file = await findArtifact(root, step.build, step.store);
          const ctrl = new AbortController();
          active.set(runId, ctrl);
          try {
            const done = await upload(file, ctrl.signal);
            deps.emit({ type: 'commands.output', runId, chunk: `\n${done.note}\n` });
            return { ...done, file: file.slice(root.length + 1), durationMs: r.durationMs };
          } finally {
            active.delete(runId);
          }
        } finally {
          await removeFiles(copied);
        }
      });
    },

    /** The plan step of an approved one-step command plan. */
    async runStep(appId: string, runId: string, raw: unknown) {
      const { withUncommitted, keepChanges, ...spec } = CommandStepSchema.parse(raw);
      const r = await run(appId, runId, spec, { withUncommitted, keepChanges }, envOf(appId, spec));
      if (failed(r))
        throw appError(
          'COMMAND_FAILED',
          `${
            r.stopped
              ? 'Stopped before it finished.'
              : r.timedOut
                ? `Didn’t finish within ${spec.timeoutMinutes} minutes and was stopped.`
                : `Exited with code ${r.exitCode ?? 'none'}.`
          }\n${last(r, 15)}`,
        );
      return {
        exitCode: r.exitCode,
        durationMs: r.durationMs,
        output: last(r, 40),
        ...(r.changedFiles ? { changedFiles: r.changedFiles.slice(0, 50) } : {}),
      };
    },

    handlers: {
      ...commandListHandlers({
        app: deps.app,
        commands: deps.commands,
        ...(deps.suggest ? { suggest: deps.suggest } : {}),
      }),
      'commands.stop': (raw: unknown) => {
        const { runId } = contract['commands.stop'].input.parse(raw);
        const ctrl = active.get(runId);
        ctrl?.abort();
        return { stopped: !!ctrl };
      },
    },
  };
}
export type CommandRuns = ReturnType<typeof makeCommandRuns>;
