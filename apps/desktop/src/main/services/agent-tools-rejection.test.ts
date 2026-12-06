import { expect, it, vi } from 'vitest';
import type { App, AppEvent } from '@daybreak/contracts';
import { buildRejectionTools } from './agent-tools-rejection';

const app = { id: '00000000-0000-4000-8000-0000000000a1', name: 'Tally', ascAppId: '123' } as App;

it('shows the reply to copy and the fix list for the rejected version, and sends nothing', async () => {
  const events: AppEvent[] = [];
  const worker = vi.fn(async () => [
    {
      appId: app.id,
      versionId: 'v',
      versionString: '2.3',
      state: 'REJECTED',
      since: Date.UTC(2026, 11, 4),
    },
  ]);
  const tool = buildRejectionTools({
    listApps: async () => [app],
    worker,
    interactions: { currentTurn: () => 'turn' },
    broadcast: (e) => events.push(e),
  })[0];
  if (!tool) throw new Error('missing tool');
  expect(tool.readOnly).toBe(true);
  const out = await tool.run(
    tool.input.parse({
      appId: app.id,
      guidelines: ['2.1'],
      summary: 'The reviewer couldn’t sign in to see the budgets.',
      reply: 'Hello, we added a demo account in App Review Information. Thank you!',
      fixes: [{ label: 'Add a demo account', detail: 'Daybreak can draft review details' }],
    }),
  );
  expect(out).toMatchObject({ presented: true, rejection: { versionString: '2.3' } });
  expect(worker).toHaveBeenCalledWith('store.rejections', {});
  const card = events[0]?.type === 'agent.presentation' ? events[0].card : null;
  expect(card?.title).toBe('App Review reply for Tally');
  expect(card?.blocks.map((b) => b.kind)).toEqual(['callout', 'checklist', 'copyable']);
  expect(card?.blocks[0]).toMatchObject({ title: 'Version 2.3 was rejected under guideline 2.1' });
  expect(card?.sources[0]?.url).toBe('https://appstoreconnect.apple.com/apps/123/distribution');
  expect(card?.actions.every((a) => a.kind !== 'open_plan')).toBe(true);
});
