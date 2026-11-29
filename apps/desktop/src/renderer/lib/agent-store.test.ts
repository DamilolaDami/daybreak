import { describe, expect, it } from 'vitest';
import { applyStreamEvent, type MessagePart } from './agent-store';

describe('applyStreamEvent', () => {
  it('appends text, tracks tools by id, and starts new paragraphs after tools', () => {
    let parts: MessagePart[] = [];
    parts = applyStreamEvent(parts, { type: 'text', delta: 'Let me ', block: false });
    parts = applyStreamEvent(parts, { type: 'text', delta: 'check.', block: false });
    parts = applyStreamEvent(parts, {
      type: 'tool',
      id: 't1',
      name: 'list_store_keys',
      status: 'running',
      input: {},
    });
    parts = applyStreamEvent(parts, {
      type: 'tool',
      id: 't1',
      name: '',
      status: 'done',
      output: '[]',
    });
    parts = applyStreamEvent(parts, { type: 'text', delta: 'No keys yet.', block: true });
    expect(parts).toEqual([
      { kind: 'text', text: 'Let me check.' },
      { kind: 'tool', id: 't1', name: 'list_store_keys', status: 'done', input: {}, output: '[]' },
      { kind: 'text', text: 'No keys yet.' },
    ]);
  });

  it('joins consecutive whole messages (Codex) as paragraphs', () => {
    let parts: MessagePart[] = [];
    parts = applyStreamEvent(parts, { type: 'text', delta: 'One.', block: false });
    parts = applyStreamEvent(parts, { type: 'text', delta: 'Two.', block: true });
    expect(parts).toEqual([{ kind: 'text', text: 'One.\n\nTwo.' }]);
  });
});

it('updates a card in its original slot and ignores late or unknown-turn presentations', async () => {
  const { ChatCardSchema, ChatPartSchema } = await import('@daybreak/contracts');
  const { useAgent } = await import('./agent-store');
  const { upsertPresentation } = await import('./agent-parts');
  const card = ChatCardSchema.parse({
    id: 'card',
    title: 'Reading',
    blocks: [{ kind: 'markdown', text: 'Step 1' }],
  });
  const first: MessagePart[] = [
    { kind: 'text', text: 'Before' },
    { kind: 'presentation', card },
    { kind: 'text', text: 'After' },
  ];
  const updated = { ...card, title: 'Complete' };
  const parts = upsertPresentation(first, updated);
  expect(parts).toHaveLength(3);
  expect(ChatPartSchema.parse(JSON.parse(JSON.stringify(parts[1])))).toMatchObject({
    kind: 'presentation',
    card: { title: 'Complete' },
  });
  useAgent.setState({
    pending: true,
    messages: [{ id: 'active', role: 'assistant', engine: 'codex', pending: true, parts: first }],
  });
  useAgent.getState().onPresentation('old', updated);
  expect(useAgent.getState().messages[0]?.parts).toEqual(first);
  useAgent.getState().onPresentation('active', updated);
  expect(useAgent.getState().messages[0]?.parts).toEqual(parts);
  useAgent.setState({
    messages: [{ id: 'active', role: 'assistant', engine: 'codex', pending: false, parts }],
  });
  useAgent.getState().onPresentation('active', card);
  expect(useAgent.getState().messages[0]?.parts).toEqual(parts);
  useAgent.setState({ pending: false, messages: [] });
});
