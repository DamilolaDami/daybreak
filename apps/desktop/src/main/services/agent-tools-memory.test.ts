import { describe, expect, it, vi } from 'vitest';
import type { AppEvent } from '@daybreak/contracts';
import { buildMemoryTools } from './agent-tools-memory';

const APP = '00000000-0000-4000-8000-000000000001';
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 5);

function tools() {
  const events: AppEvent[] = [];
  const worker = vi.fn(async (channel: string) =>
    channel === 'plans.list'
      ? [
          {
            id: '00000000-0000-4000-8000-0000000000f1',
            appId: APP,
            kind: 'rollout',
            title: 'Halt 2.9.0',
            status: 'succeeded',
            createdAt: NOW - DAY,
            steps: 1,
            done: 1,
            failed: 0,
          },
          {
            id: '00000000-0000-4000-8000-0000000000f2',
            appId: APP,
            kind: 'listing',
            title: 'Old',
            status: 'discarded',
            createdAt: NOW - 40 * DAY,
            steps: 2,
            done: 0,
            failed: 0,
          },
        ]
      : { memories: [] },
  );
  const list = buildMemoryTools(
    {
      listApps: async () => [{ id: APP, name: 'Fernly' } as never],
      broadcast: (e) => events.push(e),
      worker,
    },
    () => NOW,
  );
  const tool = (name: string) => {
    const t = list.find((x) => x.name === name);
    if (!t) throw new Error(name);
    return t;
  };
  return { tool, events, worker };
}

describe('memory tools', () => {
  it('propose_memory only shows a card; it never writes', async () => {
    const { tool, events, worker } = tools();
    const out = await tool('propose_memory').run({
      appId: APP,
      text: 'Never discount the yearly plan',
    } as never);
    expect(out).toMatchObject({ shown: true });
    expect(worker).not.toHaveBeenCalled();
    expect(events).toEqual([
      {
        type: 'agent.memoryProposal',
        proposal: expect.objectContaining({
          appId: APP,
          appName: 'Fernly',
          text: 'Never discount the yearly plan',
          reason: null,
        }),
      },
    ]);
    expect(tool('propose_memory').readOnly).toBe(true);
  });

  it('get_recent_decisions keeps the last N days, newest first', async () => {
    const { tool } = tools();
    const out = (await tool('get_recent_decisions').run({ appId: APP, days: 30 } as never)) as {
      title: string;
      outcome: string;
    }[];
    expect(out.map((p) => [p.title, p.outcome])).toEqual([['Halt 2.9.0', 'succeeded']]);
  });
});
