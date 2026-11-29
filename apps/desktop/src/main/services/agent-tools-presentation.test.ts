import { expect, it, vi } from 'vitest';
import { ChatCardSchema } from '@daybreak/contracts';
import { buildPresentationTools, presentChatCard } from './agent-tools-presentation';

it('only presents during the originating turn and never offers write actions', async () => {
  let turn: string | null = 'first';
  const broadcast = vi.fn();
  const deps = { interactions: { currentTurn: () => turn }, broadcast };
  const tool = buildPresentationTools(deps)[0];
  if (!tool) throw new Error('Missing presentation tool');
  expect(tool.readOnly).toBe(true);
  const input = tool.input.parse({
    id: 'card',
    title: 'Evidence',
    blocks: [{ kind: 'markdown', text: 'Hello' }],
  });
  await tool.run(input);
  expect(broadcast).toHaveBeenCalledWith(
    expect.objectContaining({
      type: 'agent.presentation',
      turnId: 'first',
      card: expect.objectContaining({ origin: 'agent' }),
    }),
  );
  broadcast.mockClear();
  turn = 'second';
  presentChatCard(deps, ChatCardSchema.parse(input), 'first');
  expect(broadcast).not.toHaveBeenCalled();
  turn = null;
  await expect(tool.run(input)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
});
