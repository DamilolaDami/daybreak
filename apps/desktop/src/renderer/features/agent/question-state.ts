import { create } from 'zustand';
import type { AskUserRequest } from '@daybreak/contracts';
import type { ChatMessage } from '../../lib/agent-parts';

/** Navigation only; answers stay in the composer until explicitly sent. */
export const useQuestionUi = create<{
  selectedId: string | null;
  collapsedId: string | null;
  focusVersion: number;
  open(id: string): void;
  minimize(id: string): void;
}>((set) => ({
  selectedId: null,
  collapsedId: null,
  focusVersion: 0,
  open: (id) =>
    set((s) => ({ selectedId: id, collapsedId: null, focusVersion: s.focusVersion + 1 })),
  minimize: (id) => set({ collapsedId: id }),
}));

export function pendingQuestions(messages: ChatMessage[]): AskUserRequest[] {
  return messages.flatMap((m) =>
    m.parts.flatMap((p) => (p.kind === 'question' && !p.response ? [p.request] : [])),
  );
}
