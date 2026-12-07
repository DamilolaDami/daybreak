import { create } from 'zustand';

/** Which app's "Code folder" dialog is open; the menu, Settings and palette share it. */
export const useRepoLink = create<{
  appId: string | null;
  open(appId: string): void;
  close(): void;
}>((set) => ({
  appId: null,
  open: (appId) => set({ appId }),
  close: () => set({ appId: null }),
}));
