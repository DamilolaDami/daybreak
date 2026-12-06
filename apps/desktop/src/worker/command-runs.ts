import { z } from 'zod';
import {
  CommandSpecSchema,
  contract,
  sameCommand,
  type App,
  type AppEvent,
  type CommandResult,
  type CommandSpec,
  type CommandSuggestion,
} from '@daybreak/contracts';
import { appError, type AuditLog } from '@daybreak/core';
import type { AppCommandRepo } from '@daybreak/db';
import { folderIn, prepareChecksWorktree } from './checks-worktree';
import { suggestForRepo } from './command-detect';
import { runTests } from './test-runner';

/**
 * Runs the commands the agent asks for (ADR 0022), one at a time per app, in
 * the app's checks worktree. Output streams to the chat card in small
 * batches; results are kept briefly so main can hand the agent the full tail.
 */
const FLUSH_MS = 120;
const MAX_CHUNK = 16_000;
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
}

export function makeCommandRuns(deps: CommandRunDeps) {
  const active = new Map<string, AbortController>();
  const results = new Map<string, CommandResult>();
  const queues = new Map<string, Promise<unknown>>();

  const repoOf = (appId: string) => {
    const app = deps.app(appId);
    if (!app) throw appError('NOT_FOUND', 'This app is no longer in Daybreak.');
    if (!app.repoPath) throw appError('INVALID_INPUT', `${app.name} has no linked code folder.`);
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

  async function run(appId: string, runId: string, raw: CommandSpec): Promise<CommandResult> {
    const spec = CommandSpecSchema.parse(raw);
    const repo = repoOf(appId);
    if (active.has(runId)) throw appError('INVALID_INPUT', 'This command is already running.');
    const ctrl = new AbortController();
    active.set(runId, ctrl);
    let pending = '';
    let timer: NodeJS.Timeout | undefined;
    const flush = () => {
      timer = undefined;
      while (pending) {
        deps.emit({ type: 'commands.output', runId, chunk: pending.slice(0, MAX_CHUNK) });
        pending = pending.slice(MAX_CHUNK);
      }
    };
    try {
      return await serial(appId, async () => {
        if (ctrl.signal.aborted)
          return { exitCode: null, timedOut: false, stopped: true, durationMs: 0, tail: '' };
        const root = await (deps.prepare ?? prepareChecksWorktree)(repo, deps.worktreeRoot, appId);
        const r = await (deps.run ?? runTests)({
          argv: spec.argv,
          cwd: await folderIn(root, spec.cwd),
          env: await deps.env(),
          timeoutMs: spec.timeoutMinutes * 60_000,
          signal: ctrl.signal,
          onOutput: (chunk) => {
            pending += chunk;
            timer ??= setTimeout(flush, FLUSH_MS);
          },
        });
        clearTimeout(timer);
        flush();
        const result: CommandResult = {
          exitCode: r.exitCode,
          timedOut: r.timedOut,
          stopped: r.stopped,
          durationMs: Math.round(r.durationMs),
          tail: r.tail,
        };
        results.set(runId, result);
        if (results.size > KEEP_RESULTS) results.delete(results.keys().next().value ?? '');
        return result;
      });
    } finally {
      clearTimeout(timer);
      active.delete(runId);
    }
  }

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

    /** A listed "Runs without asking" command. The worker checks the list itself. */
    async runListed(raw: unknown) {
      const q = z
        .object({
          appId: z.string().uuid(),
          runId: z.string().min(1).max(64),
          command: CommandSpecSchema,
        })
        .parse(raw);
      const listed = deps.commands
        .list(q.appId)
        .find((c) => c.mode === 'auto' && sameCommand(c, q.command));
      if (!listed)
        throw appError('FORBIDDEN', 'That command isn’t on this app’s “Runs without asking” list.');
      const spec = { argv: listed.argv, cwd: listed.cwd, timeoutMinutes: listed.timeoutMinutes };
      const result = await run(q.appId, q.runId, spec);
      deps.audit.append({
        actor: 'agent',
        action: 'command.run',
        target: `${q.appId}/${listed.id}`,
        payload: spec,
        result: {
          exitCode: result.exitCode,
          timedOut: result.timedOut,
          stopped: result.stopped,
          durationMs: result.durationMs,
        },
      });
      return result;
    },

    /** The plan step of an approved one-step command plan. */
    async runStep(appId: string, runId: string, raw: unknown) {
      const spec = CommandSpecSchema.parse(raw);
      const r = await run(appId, runId, spec);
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
      return { exitCode: r.exitCode, durationMs: r.durationMs, output: last(r, 40) };
    },

    handlers: {
      'apps.commands': async (raw: unknown) => {
        const { appId } = contract['apps.commands'].input.parse(raw);
        const app = deps.app(appId);
        if (!app) throw appError('NOT_FOUND', 'This app is no longer in Daybreak.');
        const commands = deps.commands.list(appId);
        const found = app.repoPath
          ? await (deps.suggest ?? suggestForRepo)(app.repoPath).catch(() => [])
          : [];
        return {
          commands,
          suggestions: found.filter((s) => !commands.some((c) => sameCommand(c, s))),
        };
      },
      'apps.saveCommand': (raw: unknown) => {
        const q = contract['apps.saveCommand'].input.parse(raw);
        if (!deps.app(q.appId)) throw appError('NOT_FOUND', 'This app is no longer in Daybreak.');
        const duplicate = deps.commands
          .list(q.appId)
          .find((c) => c.id !== q.id && sameCommand(c, q.command));
        if (duplicate)
          throw appError(
            'INVALID_INPUT',
            `That command is already on the list as “${duplicate.label}”.`,
          );
        return deps.commands.save(q.appId, q.id, q.command);
      },
      'apps.removeCommand': (raw: unknown) => {
        const q = contract['apps.removeCommand'].input.parse(raw);
        deps.commands.remove(q.appId, q.id);
        return { ok: true as const };
      },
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
