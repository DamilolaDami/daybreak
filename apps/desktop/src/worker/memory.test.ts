import { describe, expect, it } from 'vitest';
import type { Memory } from '@daybreak/contracts';
import { memoryPromptBlock } from './memory';

const APP = '00000000-0000-4000-8000-000000000001';
const note = (over: Partial<Memory>): Memory => ({
  id: '00000000-0000-4000-8000-0000000000a1',
  appId: null,
  text: 'Reply warmly',
  source: 'user',
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

describe('memoryPromptBlock', () => {
  it('is empty without notes', () => {
    expect(memoryPromptBlock([], [])).toBe('');
  });

  it('fences notes, names their app and marks agent suggestions', () => {
    const block = memoryPromptBlock(
      [
        note({}),
        note({ appId: APP, source: 'agent', text: 'Never discount\nthe yearly plan' }),
        note({ appId: '00000000-0000-4000-8000-000000000009', text: 'Old app note' }),
      ],
      [{ id: APP, name: 'Fernly' }],
    );
    expect(block).toContain('never approval');
    expect(block).toContain('<<<NOTES\n- [all apps] Reply warmly');
    expect(block).toContain(
      '- [Fernly] (suggested by you, confirmed by the user) Never discount the yearly plan',
    );
    expect(block).toContain('- [removed app] Old app note');
    expect(block.endsWith('NOTES>>>')).toBe(true);
  });
});
