import { create } from 'zustand';

/** Live output of running commands, by run id. Not saved: the final tail is. */
const MAX = 64 * 1024;

export const useCommandOutput = create<{
  output: Record<string, string>;
  append(runId: string, chunk: string): void;
}>((set) => ({
  output: {},
  append: (runId, chunk) =>
    set((s) => {
      const next = (s.output[runId] ?? '') + chunk;
      return { output: { ...s.output, [runId]: next.length > MAX ? next.slice(-MAX) : next } };
    }),
}));
