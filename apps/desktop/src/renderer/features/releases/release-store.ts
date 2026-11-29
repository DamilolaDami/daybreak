import { create } from 'zustand';
import { ReadReleasesSchema, ReleaseVersionSchema } from '@daybreak/contracts';

const KEY = 'daybreak.releases.read';
export function readReleaseHistory(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    const parsed = ReadReleasesSchema.safeParse(stored);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}
export const useReleases = create<{
  open: boolean;
  selectedVersion: string | null;
  readVersions: string[];
  show(version?: string): void;
  close(): void;
  markRead(version: string): void;
}>((set) => ({
  open: false,
  selectedVersion: null,
  readVersions: readReleaseHistory(),
  show: (version) => set({ open: true, selectedVersion: version ?? null }),
  close: () => set({ open: false }),
  markRead: (version) => {
    const parsed = ReleaseVersionSchema.safeParse(version);
    if (!parsed.success) return;
    set((state) => {
      const readVersions = [...new Set([...state.readVersions, parsed.data])].slice(-50);
      try {
        localStorage.setItem(KEY, JSON.stringify(readVersions));
      } catch {
        /* Reading the notes still works if storage is unavailable. */
      }
      return { readVersions };
    });
  },
}));
