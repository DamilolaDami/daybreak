import { create } from 'zustand';
import type { WizardPrefill } from '../features/apps/wizard-state';

export type Theme = 'system' | 'light' | 'dark';
export type View = 'brief' | 'reviews' | 'crashes' | 'aso' | 'activity' | 'settings' | 'app';
export type AppTab =
  'overview' | 'builds' | 'sales' | 'aso' | 'impact' | 'reviews' | 'subscriptions';
export type SettingsSection =
  | 'general'
  | 'appearance'
  | 'agents'
  | 'memory'
  | 'schedules'
  | 'keys'
  | 'apps'
  | 'budget'
  | 'about';
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  'general',
  'appearance',
  'agents',
  'memory',
  'schedules',
  'keys',
  'apps',
  'budget',
  'about',
];

const read = (): Theme => {
  try {
    const v = localStorage.getItem('daybreak.theme');
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
};

/** Theme lives on <html> for CSS, and in the native window for vibrancy. */
export function applyTheme(t: Theme) {
  if (t === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  void window.daybreak.invoke('app.setTheme', { theme: t });
}

/** Where the user was, restored on launch. Per-viewer convenience only. */
const NAV_KEY = 'daybreak.nav';
const VIEWS: readonly View[] = [
  'brief',
  'reviews',
  'crashes',
  'aso',
  'activity',
  'settings',
  'app',
];
const TABS: readonly AppTab[] = [
  'overview',
  'builds',
  'sales',
  'aso',
  'impact',
  'reviews',
  'subscriptions',
];
type Nav = Pick<
  UiState,
  'view' | 'selectedAppId' | 'appTab' | 'sidebarOpen' | 'settingsSection' | 'returnView'
>;

function readNav(): Partial<Nav> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(NAV_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return {};
    const o = raw as Record<string, unknown>;
    const id = (v: unknown) => (typeof v === 'string' && v.length <= 64 ? v : null);
    return {
      ...(VIEWS.includes(o.view as View) ? { view: o.view as View } : {}),
      ...(TABS.includes(o.appTab as AppTab) ? { appTab: o.appTab as AppTab } : {}),
      selectedAppId: id(o.selectedAppId),
      ...(typeof o.sidebarOpen === 'boolean' ? { sidebarOpen: o.sidebarOpen } : {}),
      ...(SETTINGS_SECTIONS.includes(o.settingsSection as SettingsSection)
        ? { settingsSection: o.settingsSection as SettingsSection }
        : {}),
      ...(VIEWS.includes(o.returnView as View) && o.returnView !== 'settings'
        ? { returnView: o.returnView as View }
        : {}),
    };
  } catch {
    return {};
  }
}

interface UiState {
  view: View;
  selectedAppId: string | null;
  appTab: AppTab;
  /** Open one app's page, on a tab. */
  openApp(id: string, tab?: AppTab): void;
  setAppTab(tab: AppTab): void;
  sidebarOpen: boolean;
  theme: Theme;
  selectedPlanId: string | null;
  planDialogOpen: boolean;
  openPlan(id: string): void;
  openPlans(): void;
  closePlan(): void;
  /** The screenshot manager dialog, for one app. */
  screenshotsAppId: string | null;
  openScreenshots(appId: string): void;
  closeScreenshots(): void;
  /** The weekly recap dialog. */
  recapOpen: boolean;
  openRecap(): void;
  closeRecap(): void;
  selectedReviewId: string | null;
  reviewDialogOpen: boolean;
  reviewPreferencesOpen: boolean;
  /** The welcome flow, opened from the palette after first run. */
  onboardingOpen: boolean;
  setOnboardingOpen(open: boolean): void;
  /** Crashes view filter: one app, or null for all. */
  crashesAppId: string | null;
  openCrashes(appId?: string | null): void;
  openReview(id: string): void;
  closeReview(): void;
  openReviewPreferences(): void;
  closeReviewPreferences(): void;
  addAppOpen: boolean;
  addAppPrefill: WizardPrefill | null;
  openAddApp(prefill?: WizardPrefill): void;
  closeAddApp(): void;
  go(view: View): void;
  select(id: string | null): void;
  toggleSidebar(): void;
  cycleTheme(): void;
  setTheme(t: Theme): void;
  settingsSection: SettingsSection;
  /** Where "Back to app" returns to. */
  returnView: View;
  openSettings(section?: SettingsSection): void;
  paletteOpen: boolean;
  openPalette(): void;
  closePalette(): void;
  leaveSettings(): void;
}

export const useUi = create<UiState>((set, get) => ({
  view: 'brief',
  selectedAppId: null,
  appTab: 'overview',
  openApp: (id, tab = 'overview') => set({ selectedAppId: id, view: 'app', appTab: tab }),
  setAppTab: (appTab) => set({ appTab }),
  sidebarOpen: true,
  theme: read(),
  selectedPlanId: null,
  planDialogOpen: false,
  openPlan: (id) => set({ selectedPlanId: id, planDialogOpen: true }),
  openPlans: () => set({ selectedPlanId: null, planDialogOpen: true }),
  closePlan: () => set({ planDialogOpen: false }),
  screenshotsAppId: null,
  openScreenshots: (appId) => set({ screenshotsAppId: appId }),
  closeScreenshots: () => set({ screenshotsAppId: null }),
  recapOpen: false,
  openRecap: () => set({ recapOpen: true }),
  closeRecap: () => set({ recapOpen: false }),
  selectedReviewId: null,
  reviewDialogOpen: false,
  reviewPreferencesOpen: false,
  onboardingOpen: false,
  setOnboardingOpen: (onboardingOpen) => set({ onboardingOpen }),
  crashesAppId: null,
  openCrashes: (appId = null) => set({ view: 'crashes', crashesAppId: appId }),
  openReview: (id) => set({ selectedReviewId: id, reviewDialogOpen: true }),
  closeReview: () => set({ reviewDialogOpen: false }),
  openReviewPreferences: () => set({ reviewPreferencesOpen: true }),
  closeReviewPreferences: () => set({ reviewPreferencesOpen: false }),
  addAppOpen: false,
  addAppPrefill: null,
  openAddApp: (prefill) => set({ addAppOpen: true, addAppPrefill: prefill ?? null }),
  closeAddApp: () => set({ addAppOpen: false }),
  go: (view) =>
    set((s) => ({
      view,
      ...(view === 'settings' && s.view !== 'settings' ? { returnView: s.view } : {}),
    })),
  paletteOpen: false,
  openPalette: () => set({ paletteOpen: true }),
  closePalette: () => set({ paletteOpen: false }),
  settingsSection: 'general',
  returnView: 'brief',
  openSettings: (section) =>
    set((s) => ({
      view: 'settings',
      settingsSection: section ?? s.settingsSection,
      ...(s.view !== 'settings' ? { returnView: s.view } : {}),
    })),
  leaveSettings: () => set((s) => ({ view: s.returnView === 'settings' ? 'brief' : s.returnView })),
  select: (id) => set({ selectedAppId: id, view: id ? 'app' : get().view, appTab: 'overview' }),
  toggleSidebar: () => set({ sidebarOpen: !get().sidebarOpen }),
  ...readNav(),
  setTheme: (t) => {
    try {
      localStorage.setItem('daybreak.theme', t);
    } catch {
      // Per-viewer convenience only.
    }
    applyTheme(t);
    set({ theme: t });
  },
  cycleTheme: () => {
    const order: Theme[] = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(get().theme) + 1) % order.length] ?? 'system';
    try {
      localStorage.setItem('daybreak.theme', next);
    } catch {
      // Per-viewer convenience only.
    }
    applyTheme(next);
    set({ theme: next });
  },
}));

useUi.subscribe((s, prev) => {
  if (
    s.view === prev.view &&
    s.selectedAppId === prev.selectedAppId &&
    s.appTab === prev.appTab &&
    s.sidebarOpen === prev.sidebarOpen &&
    s.settingsSection === prev.settingsSection &&
    s.returnView === prev.returnView
  )
    return;
  const nav: Nav = {
    view: s.view,
    selectedAppId: s.selectedAppId,
    appTab: s.appTab,
    sidebarOpen: s.sidebarOpen,
    settingsSection: s.settingsSection,
    returnView: s.returnView,
  };
  try {
    localStorage.setItem(NAV_KEY, JSON.stringify(nav));
  } catch {
    // Storage blocked: navigation just isn't restored.
  }
});
