import type { AgentEngine, AgentEngineStatus } from '@daybreak/contracts';

export const ENGINES: { id: AgentEngine; label: string }[] = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'codex', label: 'Codex' },
];
export const engineLabel = (e: AgentEngine) => ENGINES.find((x) => x.id === e)?.label ?? e;

export function engineDetail(e: AgentEngine, s: AgentEngineStatus | undefined): string {
  if (!s) return 'Checking…';
  if (!s.installed) return 'Not installed';
  if (s.signedIn === false) return `Not signed in · ${s.loginCommand}`;
  const plan =
    s.billing === 'subscription'
      ? e === 'claude'
        ? 'Claude subscription'
        : 'ChatGPT subscription'
      : s.billing === 'api'
        ? 'API key'
        : 'Signed in';
  return s.version ? `${plan} · v${s.version}` : plan;
}

export const isReady = (s: AgentEngineStatus | undefined) =>
  Boolean(s?.installed && s.signedIn !== false);
