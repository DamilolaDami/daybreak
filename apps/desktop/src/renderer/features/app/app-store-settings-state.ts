import { create } from 'zustand';

type Section = 'categories' | 'ageRating';
export const useAppStoreSettingsDialog = create<{
  target: { appId: string; section: Section } | null;
  open(appId: string, section: Section): void;
  close(): void;
}>((set) => ({
  target: null,
  open: (appId, section) => set({ target: { appId, section } }),
  close: () => set({ target: null }),
}));
