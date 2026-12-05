import { mkdirSync } from 'node:fs';
import { z } from 'zod';
import { contract, DEFAULT_SETTINGS, type AppSettings, type AppEvent } from '@daybreak/contracts';
import { probeLocalCli, runChatTurn } from '@daybreak/llm';

import { agentSystemPrompt } from './agent-prompt';

const STATUS_TTL_MS = 60_000;

/**
 * Where the user is, sent with every turn: resumed CLI sessions keep only
 * the first turn's system prompt, so it can't carry anything that changes.
 */
function withLocation(
  message: string,
  ctx?: {
    view: string;
    appName: string | null;
    appId?: string | null | undefined;
    tab?: string | undefined;
  },
) {
  if (!ctx) return message;
  const where = ctx.appName
    ? `viewing the app "${ctx.appName}"${ctx.appId ? ` (appId ${ctx.appId})` : ''}${ctx.tab ? `, ${ctx.tab} tab` : ''}`
    : `on the ${ctx.view} page, no app selected`;
  return `[Daybreak: the user is ${where}]\n\n${message}`;
}

export function makeAgentChat(
  emit: (event: AppEvent) => void,
  getSettings: () => AppSettings = () => DEFAULT_SETTINGS,
  /** Saved notes for a new chat's system prompt (resumed sessions keep their first one). */
  notes: () => string = () => '',
) {
  const env = z
    .object({
      DAYBREAK_AGENT_DIR: z.string().min(1),
      DAYBREAK_MCP_URL: z.url().optional(),
      DAYBREAK_MCP_TOKEN: z.string().min(1).optional(),
    })
    .parse(process.env);
  const agentDir = env.DAYBREAK_AGENT_DIR;
  mkdirSync(agentDir, { recursive: true });
  const mcp =
    env.DAYBREAK_MCP_URL && env.DAYBREAK_MCP_TOKEN
      ? { url: env.DAYBREAK_MCP_URL, token: env.DAYBREAK_MCP_TOKEN }
      : null;

  const activeTurns = new Map<string, AbortController>();

  let status: { at: number; value: Promise<unknown> } | null = null;
  const engineStatus = () => {
    if (!status || Date.now() - status.at > STATUS_TTL_MS) {
      status = {
        at: Date.now(),
        value: Promise.all([probeLocalCli('claude'), probeLocalCli('codex')]).then((list) => ({
          engines: list.map(
            ({ cli, installed, version, path, signedIn, billing, loginCommand }) => ({
              engine: cli,
              installed,
              version,
              path,
              signedIn,
              billing,
              loginCommand,
            }),
          ),
        })),
      };
    }
    return status.value;
  };

  return {
    'agent.status': () => engineStatus(),
    'agent.cancel': (raw: unknown) => {
      const { turnId } = contract['agent.cancel'].input.parse(raw);
      activeTurns.get(turnId)?.abort();
      return { ok: true };
    },
    'agent.send': async (raw: unknown) => {
      const q = contract['agent.send'].input.parse(raw);
      const controller = new AbortController();
      activeTurns.set(q.turnId, controller);
      try {
        return await runChatTurn({
          signal: controller.signal,
          timeoutMs: 1_920_000,
          cli: q.engine,
          model: getSettings()[q.engine === 'claude' ? 'claudeModel' : 'codexModel'] || undefined,
          prompt: withLocation(q.message, q.context),
          system: [agentSystemPrompt(), notes()].filter(Boolean).join('\n\n'),
          sessionId: q.sessionId,
          cwd: agentDir,
          mcp,
          onEvent: (event) => emit({ type: 'agent.stream', turnId: q.turnId, event }),
        });
      } finally {
        activeTurns.delete(q.turnId);
      }
    },
  };
}
