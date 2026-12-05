import { utilityProcess, type UtilityProcess } from 'electron';
import type { AppEvent, AppError } from '@daybreak/contracts';
import { AppFailure, toAppError } from '@daybreak/core';
import {
  workerTimeoutMs,
  type MainToWorker,
  type InternalChannel,
  type WorkerChannel,
  type WorkerRequestMethod,
  type WorkerToMain,
} from '../shared/worker-protocol';

type Pending = { resolve: (v: unknown) => void; reject: (e: unknown) => void };

/** Main's handle on the worker: request/reply over the utilityProcess port. */
export function startWorker(opts: {
  entry: string;
  dbPath: string;
  agentDir: string;
  /** Screenshots picked for upload, named by SHA-256 (the worker re-checks them). */
  stagingDir: string;
  /** Where crash-fix branches get their own git worktrees. */
  worktreeDir: string;
  /** Daybreak's MCP tool server, handed to the agent CLIs. */
  mcp: { url: string; token: string };
  /** Answers the worker's requests (e.g. a secret for one sync job). */
  onRequest: (method: WorkerRequestMethod, params: unknown) => Promise<unknown>;
  onEvent: (e: AppEvent) => void;
  onExit: (code: number) => void;
}) {
  let ready = false;
  let nextId = 1;
  const pending = new Map<number, Pending>();
  let readyWaiters: (() => void)[] = [];

  const child: UtilityProcess = utilityProcess.fork(opts.entry, [], {
    serviceName: 'Daybreak Worker',
    env: {
      ...process.env,
      DAYBREAK_DB_PATH: opts.dbPath,
      DAYBREAK_STAGING_DIR: opts.stagingDir,
      DAYBREAK_WORKTREE_DIR: opts.worktreeDir,
      DAYBREAK_AGENT_DIR: opts.agentDir,
      DAYBREAK_MCP_URL: opts.mcp.url,
      DAYBREAK_MCP_TOKEN: opts.mcp.token,
    },
    stdio: 'inherit',
  });

  child.on('message', (msg: WorkerToMain) => {
    switch (msg.kind) {
      case 'ready':
        ready = true;
        readyWaiters.forEach((w) => w());
        readyWaiters = [];
        opts.onEvent({ type: 'worker.ready' });
        return;
      case 'fatal':
        console.error('[worker] fatal:', msg.message);
        return;
      case 'event':
        opts.onEvent(msg.event);
        return;
      case 'request':
        opts.onRequest(msg.method, msg.params).then(
          (data) =>
            child.postMessage({ kind: 'response', id: msg.id, ok: true, data } as MainToWorker),
          (err: unknown) =>
            child.postMessage({
              kind: 'response',
              id: msg.id,
              ok: false,
              error: toAppError(err),
            } as MainToWorker),
        );
        return;
      case 'reply': {
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.data);
        else p.reject(toFailure(msg.error));
      }
    }
  });

  child.on('exit', (code) => {
    ready = false;
    for (const p of pending.values())
      p.reject(new AppFailure('UNAVAILABLE', 'Worker stopped', true));
    pending.clear();
    opts.onExit(code);
  });

  const whenReady = () =>
    ready ? Promise.resolve() : new Promise<void>((r) => readyWaiters.push(r));

  async function call(channel: WorkerChannel | InternalChannel, input: unknown): Promise<unknown> {
    await whenReady();
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new AppFailure('UNAVAILABLE', 'Worker did not answer in time', true));
      }, workerTimeoutMs(channel));
      pending.set(id, {
        resolve: (v) => (clearTimeout(timer), resolve(v)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      });
      child.postMessage({ kind: 'call', id, channel, input } as MainToWorker);
    });
  }

  return { call, isReady: () => ready, stop: () => child.kill() };
}

const toFailure = (e: AppError) => new AppFailure(e.code, e.message, e.retryable ?? false);
