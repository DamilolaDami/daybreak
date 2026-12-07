import type { AppEvent, CommandEnv, CommandResult, CommandSpec } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { folderIn } from './checks-worktree';
import { runTests } from './test-runner';

const FLUSH_MS = 120;
const MAX_CHUNK = 16_000;
const KEEP_RESULTS = 20;

/**
 * Run one command in a prepared worktree, streaming output under `runId` to
 * the chat card in small batches and keeping the result for main to read.
 */
export function makeExec(deps: {
  emit(e: AppEvent): void;
  env(): Promise<Record<string, string>>;
  active: Map<string, AbortController>;
  results: Map<string, CommandResult>;
  run?: typeof runTests;
}) {
  const { active, results } = deps;
  return async function exec(
    root: string,
    runId: string,
    spec: CommandSpec,
    env: CommandEnv = {},
  ): Promise<CommandResult> {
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
      const r = await (deps.run ?? runTests)({
        argv: spec.argv,
        cwd: await folderIn(root, spec.cwd),
        // The user's own variables for a listed command, over the toolchain allowlist.
        env: { ...(await deps.env()), ...env },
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
    } finally {
      clearTimeout(timer);
      active.delete(runId);
    }
  };
}
