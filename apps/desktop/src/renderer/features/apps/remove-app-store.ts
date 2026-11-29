import { create } from 'zustand';
import type { App } from '@daybreak/contracts';

export const useAppRemoval = create<{ app: App | null; request(app: App): void; close(): void }>(
  (set) => ({
    app: null,
    request: (app) => set({ app }),
    close: () => set({ app: null }),
  }),
);
