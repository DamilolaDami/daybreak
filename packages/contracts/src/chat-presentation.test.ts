import { expect, it } from 'vitest';
import { ChatCardInputSchema, ChatCardSchema, ChatChartSchema } from './chat-presentation';
import { ChatPartSchema } from './chat-parts';

const input = {
  id: 'summary',
  title: 'Summary',
  blocks: [{ kind: 'markdown', text: '**Ready**' }],
};
it('round-trips saved rich cards without allowing model-authored provenance or executable actions', () => {
  const card = ChatCardSchema.parse(input);
  expect(ChatPartSchema.parse(JSON.parse(JSON.stringify({ kind: 'presentation', card })))).toEqual({
    kind: 'presentation',
    card,
  });
  expect(ChatCardInputSchema.safeParse({ ...input, origin: 'tool' }).success).toBe(false);
  for (const action of [
    { kind: 'apply_plan', label: 'Apply' },
    { kind: 'navigate', label: 'Open', view: 'brief', script: 'run()' },
  ])
    expect(ChatCardInputSchema.safeParse({ ...input, actions: [action] }).success).toBe(false);
  for (const url of ['javascript:alert(1)', 'file:///tmp/key', 'https://user:secret@example.com'])
    expect(
      ChatCardInputSchema.safeParse({ ...input, sources: [{ label: 'Source', url }] }).success,
    ).toBe(false);
});
it('keeps missing chart values distinct from zero and rejects ambiguous or unbounded data', () => {
  const chart = {
    kind: 'chart',
    title: 'Downloads',
    style: 'line',
    source: 'Reports',
    format: { kind: 'count' },
    labels: ['A', 'B'],
    series: [{ name: 'Downloads', values: [0, null] }],
  };
  expect(ChatChartSchema.parse(chart).series[0]?.values).toEqual([0, null]);
  expect(ChatChartSchema.safeParse({ ...chart, labels: ['A', 'A'] }).success).toBe(false);
  expect(
    ChatChartSchema.safeParse({ ...chart, series: [{ name: 'Downloads', values: [1, 2, 3] }] })
      .success,
  ).toBe(false);
  expect(
    ChatChartSchema.safeParse({ ...chart, series: [{ name: 'Downloads', values: [1.5, 2] }] })
      .success,
  ).toBe(false);
  expect(
    ChatCardInputSchema.safeParse({
      ...input,
      blocks: [{ kind: 'table', title: 'Data', columns: ['A'], rows: [['one', 'two']] }],
    }).success,
  ).toBe(false);
});
