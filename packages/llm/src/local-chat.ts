import { spawn } from 'node:child_process';
import { appError } from '@daybreak/core';
import { childEnv, newestLocalCli, type LocalCli } from './local-cli';

/**
 * One streamed chat turn through a CLI the user is already signed in to.
 *
 * Safety (AGENTS.md §6):
 *  - Claude Code: `--tools ""` removes every built-in tool (no shell, no file
 *    edits), `--setting-sources ""` and `--strict-mcp-config` ignore the
 *    user's own settings, hooks and MCP servers, and only Daybreak's MCP tools
 *    are allowed.
 *  - Codex: `--sandbox read-only`, plus Daybreak's MCP server.
 *  - Both run in a dedicated empty folder, never the user's repo.
 * Daybreak's tools only read or propose; nothing they do writes to a store.
 */

export interface McpEndpoint {
  url: string;
  token: string;
}

export interface ChatTurn {
  cli: LocalCli;
  model?: string;
  prompt: string;
  /** Instructions for the first turn. Resumed turns already carry them. */
  system: string;
  sessionId: string | null;
  cwd: string;
  mcp?: McpEndpoint | null;
  onEvent?: (e: ChatStreamEvent) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** One-shot structured work must not load user MCP servers or rules. */
  isolated?: boolean;
}

export type ChatStreamEvent =
  /** Text to append. `block` starts a new paragraph (a separate message). */
  | { type: 'text'; delta: string; block: boolean }
  | {
      type: 'tool';
      id: string;
      /** Daybreak tool name without the MCP prefix, or the CLI's own tool kind. */
      name: string;
      status: 'running' | 'done' | 'error';
      input?: unknown;
      output?: string;
    };

export interface ChatReply {
  text: string;
  sessionId: string | null;
  usage: { inputTokens: number; outputTokens: number };
  durationMs: number;
}

const MCP_SERVER = 'daybreak';
const toolName = (raw: string) => raw.replace(/^mcp__daybreak__/, '');

export function claudeChatArgs(
  t: Pick<ChatTurn, 'system' | 'sessionId' | 'mcp' | 'isolated' | 'model'>,
): string[] {
  const args = [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--tools',
    '',
    '--setting-sources',
    '',
    '--strict-mcp-config',
  ];
  if (t.mcp) {
    const config = {
      mcpServers: {
        [MCP_SERVER]: {
          type: 'http',
          url: t.mcp.url,
          headers: { Authorization: `Bearer ${t.mcp.token}` },
        },
      },
    };
    args.push('--mcp-config', JSON.stringify(config), '--allowedTools', `mcp__${MCP_SERVER}`);
  }
  if (t.isolated && !t.mcp) args.push('--mcp-config', JSON.stringify({ mcpServers: {} }));
  if (t.model && !t.sessionId) args.push('--model', t.model);
  if (t.sessionId) args.push('--resume', t.sessionId);
  else args.push('--append-system-prompt', t.system);
  return args;
}

/** The MCP token travels in an env var, never on the command line. */
export const CODEX_TOKEN_ENV = 'DAYBREAK_MCP_TOKEN';

export function codexChatArgs(
  t: Pick<ChatTurn, 'system' | 'sessionId' | 'prompt' | 'cwd' | 'mcp' | 'isolated' | 'model'>,
): string[] {
  const base = ['exec', '--json', '--sandbox', 'read-only', '--skip-git-repo-check', '-C', t.cwd];
  if (t.model && !t.sessionId) base.push('--model', t.model);
  if (t.isolated) base.push('--ignore-user-config', '--ignore-rules');
  if (t.mcp) {
    base.push(
      '-c',
      `mcp_servers.${MCP_SERVER}.url=${JSON.stringify(t.mcp.url)}`,
      '-c',
      `mcp_servers.${MCP_SERVER}.bearer_token_env_var=${JSON.stringify(CODEX_TOKEN_ENV)}`,
      // `exec` can't ask the user, so Codex refuses any tool not marked
      // read-only ("requires approval, but approval policy is never").
      // Daybreak's own tools only read or *propose*; the human gate is the
      // plan/proposal card in Daybreak. Scoped to this one server.
      '-c',
      `mcp_servers.${MCP_SERVER}.default_tools_approval_mode="approve"`,
      '-c',
      `mcp_servers.${MCP_SERVER}.tool_timeout_sec=1800`,
    );
  }
  return t.sessionId
    ? [...base, 'resume', t.sessionId, t.prompt]
    : [...base, `${t.system}\n\n---\n\n${t.prompt}`];
}

type Obj = Record<string, unknown>;
const asObj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});

const textOf = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content
          .map((c) => (typeof asObj(c).text === 'string' ? (asObj(c).text as string) : ''))
          .join('')
      : '';

/** Incremental parser for one CLI's JSON-lines output. */
export interface StreamParser {
  line(raw: string): void;
  finish(): Omit<ChatReply, 'durationMs'>;
}

/** Claude Code `--output-format stream-json --include-partial-messages`. */
export function claudeStreamParser(emit: (e: ChatStreamEvent) => void): StreamParser {
  let sessionId: string | null = null;
  let result: Obj | null = null;
  let streamed = '';
  let lastWasTool = false;
  let sawText = false;

  return {
    line(raw) {
      let e: Obj;
      try {
        e = JSON.parse(raw) as Obj;
      } catch {
        return;
      }
      if (typeof e.session_id === 'string') sessionId = e.session_id;
      if (e.type === 'stream_event') {
        const ev = asObj(e.event);
        const delta = asObj(ev.delta);
        if (
          ev.type === 'content_block_delta' &&
          delta.type === 'text_delta' &&
          typeof delta.text === 'string'
        ) {
          emit({ type: 'text', delta: delta.text, block: lastWasTool && !streamed.endsWith('\n') });
          streamed += delta.text;
          lastWasTool = false;
          sawText = true;
        }
      } else if (e.type === 'assistant') {
        for (const b of (asObj(e.message).content as unknown[]) ?? []) {
          const block = asObj(b);
          if (block.type === 'tool_use' && typeof block.id === 'string') {
            emit({
              type: 'tool',
              id: block.id,
              name: toolName(String(block.name)),
              status: 'running',
              input: block.input,
            });
            lastWasTool = true;
          } else if (block.type === 'text' && !sawText && typeof block.text === 'string') {
            // No partial deltas arrived (older CLI): emit the whole block.
            emit({ type: 'text', delta: block.text, block: streamed.length > 0 });
            streamed += block.text;
          }
        }
        sawText = false;
      } else if (e.type === 'user') {
        for (const b of (asObj(e.message).content as unknown[]) ?? []) {
          const block = asObj(b);
          if (block.type === 'tool_result' && typeof block.tool_use_id === 'string') {
            emit({
              type: 'tool',
              id: block.tool_use_id,
              name: '',
              status: block.is_error ? 'error' : 'done',
              output: textOf(block.content).slice(0, 2000),
            });
          }
        }
      } else if (e.type === 'result') {
        result = e;
      }
    },
    finish() {
      if (!result) throw appError('PROVIDER_ERROR', 'Claude Code stopped before answering.');
      if (result.is_error === true) {
        const msg =
          typeof result.result === 'string' ? result.result : 'Claude Code could not answer.';
        throw appError('PROVIDER_ERROR', msg.slice(0, 300));
      }
      const usage = asObj(result.usage);
      return {
        text: typeof result.result === 'string' && result.result ? result.result : streamed,
        sessionId,
        usage: {
          inputTokens: Number(usage.input_tokens ?? 0) + Number(usage.cache_read_input_tokens ?? 0),
          outputTokens: Number(usage.output_tokens ?? 0),
        },
      };
    },
  };
}

/** Codex `exec --json` (one item event per line; messages arrive whole). */
export function codexStreamParser(emit: (e: ChatStreamEvent) => void): StreamParser {
  let sessionId: string | null = null;
  const texts: string[] = [];
  let error: string | null = null;
  let usage = { inputTokens: 0, outputTokens: 0 };

  return {
    line(raw) {
      let e: Obj;
      try {
        e = JSON.parse(raw) as Obj;
      } catch {
        return;
      }
      const item = asObj(e.item);
      const id = typeof item.id === 'string' ? item.id : '';
      if (e.type === 'thread.started' && typeof e.thread_id === 'string') sessionId = e.thread_id;
      else if (
        e.type === 'item.completed' &&
        item.type === 'agent_message' &&
        typeof item.text === 'string'
      ) {
        emit({ type: 'text', delta: item.text, block: texts.length > 0 });
        texts.push(item.text);
      } else if (
        (e.type === 'item.started' || e.type === 'item.completed') &&
        item.type === 'mcp_tool_call'
      ) {
        const failed = item.error != null || item.status === 'failed';
        emit({
          type: 'tool',
          id,
          name: String(item.tool ?? 'tool'),
          status: e.type === 'item.started' ? 'running' : failed ? 'error' : 'done',
          input: item.arguments,
          ...(e.type === 'item.completed'
            ? {
                output: (failed
                  ? String(asObj(item.error).message ?? 'Failed')
                  : textOf(asObj(item.result).content)
                ).slice(0, 2000),
              }
            : {}),
        });
      } else if (
        (e.type === 'item.started' || e.type === 'item.completed') &&
        item.type === 'command_execution'
      ) {
        emit({
          type: 'tool',
          id,
          name: 'command',
          status: e.type === 'item.started' ? 'running' : 'done',
          input: { command: item.command },
        });
      } else if (e.type === 'turn.completed') {
        const u = asObj(e.usage);
        usage = {
          inputTokens: Number(u.input_tokens ?? 0),
          outputTokens: Number(u.output_tokens ?? 0),
        };
      } else if (e.type === 'error' || e.type === 'turn.failed') {
        const m = asObj(e.error).message ?? e.message;
        error = typeof m === 'string' ? m : 'Codex could not answer.';
      }
    },
    finish() {
      if (texts.length === 0)
        throw appError('PROVIDER_ERROR', (error ?? 'Codex returned no reply.').slice(0, 300));
      return { text: texts.join('\n\n'), sessionId, usage };
    },
  };
}

const DEFAULT_TIMEOUT_MS = 170_000;

export async function runChatTurn(turn: ChatTurn): Promise<ChatReply> {
  const path = await newestLocalCli(turn.cli);
  if (!path) {
    throw appError(
      'UNAVAILABLE',
      `${turn.cli === 'claude' ? 'Claude Code' : 'Codex'} is not installed.`,
    );
  }

  const args = turn.cli === 'claude' ? claudeChatArgs(turn) : codexChatArgs(turn);
  const started = Date.now();
  const env = await childEnv({
    ...(turn.cli === 'codex' && turn.mcp ? { [CODEX_TOKEN_ENV]: turn.mcp.token } : {}),
    MCP_TOOL_TIMEOUT: '1800000',
    CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: '1800000',
    CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS: '0',
  });
  const emit = turn.onEvent ?? (() => undefined);
  const parser = turn.cli === 'claude' ? claudeStreamParser(emit) : codexStreamParser(emit);

  await new Promise<void>((resolve, reject) => {
    const child = spawn(path, args, {
      cwd: turn.cwd,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: true,
    });
    let pending = '';
    let err = '';
    let gotOutput = false;
    const kill = () => {
      // Whole process group: CLIs spawn helpers of their own.
      try {
        if (child.pid) process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
    };
    const timer = setTimeout(() => {
      kill();
      reject(appError('UNAVAILABLE', 'The agent took too long to answer.', true));
    }, turn.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const abort = () => {
      kill();
      reject(appError('UNAVAILABLE', 'The agent turn was stopped.'));
    };
    turn.signal?.addEventListener('abort', abort, { once: true });
    if (turn.signal?.aborted) abort();

    child.stdout.on('data', (d: Buffer) => {
      gotOutput = true;
      pending += d.toString();
      let nl: number;
      while ((nl = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, nl).trim();
        pending = pending.slice(nl + 1);
        if (line.startsWith('{')) parser.line(line);
      }
    });
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      turn.signal?.removeEventListener('abort', abort);
      if (pending.trim().startsWith('{')) parser.line(pending.trim());
      if (code === 0 || gotOutput) resolve();
      else if (/log ?in|auth|sign in/i.test(err)) {
        reject(
          appError(
            'AUTH_EXPIRED',
            `Sign in first: run \`${turn.cli === 'claude' ? 'claude auth login' : 'codex login'}\`.`,
          ),
        );
      } else {
        reject(
          appError(
            'PROVIDER_ERROR',
            err.trim().split('\n').pop()?.slice(0, 300) || 'The agent stopped.',
          ),
        );
      }
    });

    if (turn.cli === 'claude') child.stdin.end(turn.prompt);
    else child.stdin.end();
  });

  const parsed = parser.finish();
  return {
    ...parsed,
    sessionId: parsed.sessionId ?? turn.sessionId,
    durationMs: Date.now() - started,
  };
}
