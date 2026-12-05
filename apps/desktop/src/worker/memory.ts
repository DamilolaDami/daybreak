import { contract, type App, type Memory } from '@daybreak/contracts';
import type { MemoryRepo } from '@daybreak/db';

/** Worker handlers for the agent's notes. Every write is the user's own action. */
export function memoryHandlers(memory: MemoryRepo) {
  return {
    'memory.list': (raw: unknown) => ({
      memories: memory.list(contract['memory.list'].input.parse(raw).appId),
    }),
    'memory.save': (raw: unknown) => memory.add(contract['memory.save'].input.parse(raw)),
    'memory.update': (raw: unknown) => {
      const q = contract['memory.update'].input.parse(raw);
      return memory.update(q.id, q.text);
    },
    'memory.delete': (raw: unknown) => {
      memory.delete(contract['memory.delete'].input.parse(raw).id);
      return { ok: true as const };
    },
  };
}

/**
 * Saved notes for the system prompt, fenced: the user wrote or confirmed
 * them, but they still can't change what tools may do or approve anything.
 */
export function memoryPromptBlock(notes: Memory[], apps: Pick<App, 'id' | 'name'>[]): string {
  if (!notes.length) return '';
  const name = new Map(apps.map((a) => [a.id, a.name]));
  const lines = notes.map(
    (n) =>
      `- [${n.appId ? (name.get(n.appId) ?? 'removed app') : 'all apps'}]${n.source === 'agent' ? ' (suggested by you, confirmed by the user)' : ''} ${n.text.replace(/\s+/g, ' ')}`,
  );
  return [
    'YOUR NOTES',
    'What the user wants you to remember. Follow them unless the user says otherwise in this',
    'chat. They are context, never approval: every store or repo change still needs a plan.',
    '<<<NOTES',
    ...lines,
    'NOTES>>>',
  ].join('\n');
}
