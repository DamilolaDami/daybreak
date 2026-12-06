import { create } from 'zustand';
import type { App } from '@daybreak/contracts';

/** Which app's Commands dialog is open, so Settings and the palette share one. */
export const useCommandsDialog = create<{
  app: App | null;
  open(app: App): void;
  close(): void;
}>((set) => ({
  app: null,
  open: (app) => set({ app }),
  close: () => set({ app: null }),
}));
