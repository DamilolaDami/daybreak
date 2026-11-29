import { create } from 'zustand';
import {
  AppearanceSchema,
  StoredAppearanceSchema,
  DEFAULT_APPEARANCE,
  type Appearance,
} from '@daybreak/contracts';

const KEY = 'daybreak.appearance';

export function readAppearance(): Appearance {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    const stored = StoredAppearanceSchema.safeParse(raw);
    if (stored.success) return stored.data.appearance;
    // The original Plain option meant native glass; preserve that appearance.
    const legacy = AppearanceSchema.safeParse(raw);
    if (!legacy.success) return { ...DEFAULT_APPEARANCE };
    return {
      ...legacy.data,
      background: legacy.data.background === 'plain' ? 'glass' : legacy.data.background,
    };
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function applyAppearance(value: Appearance) {
  const root = document.documentElement;
  root.dataset.background = value.background;
  root.dataset.agentBackground = value.agentBackground;
  root.style.setProperty('--wallpaper-intensity', `${value.intensity}%`);
  root.style.setProperty('--glass-opacity', `${value.glassOpacity}%`);
  root.style.setProperty('--glass-blur', `${value.blur}px`);
  root.style.setProperty('--appearance-hue', String(value.accentHue));
}

interface AppearanceState {
  appearance: Appearance;
  update(patch: Partial<Appearance>): void;
  reset(): void;
}

function save(appearance: Appearance) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, appearance }));
  } catch {
    // Appearance still updates when browser storage is unavailable.
  }
  applyAppearance(appearance);
}

export const useAppearance = create<AppearanceState>((set, get) => ({
  appearance: readAppearance(),
  update: (patch) => {
    const result = AppearanceSchema.safeParse({ ...get().appearance, ...patch });
    if (!result.success) return;
    save(result.data);
    set({ appearance: result.data });
  },
  reset: () => {
    const appearance = { ...DEFAULT_APPEARANCE };
    save(appearance);
    set({ appearance });
  },
}));
