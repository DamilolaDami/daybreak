// Mock mode: frame a screenshot from the address bar (view, app, tab, theme,
// background, and which dialog to open).
import { DEFAULT_APPEARANCE } from '@daybreak/contracts';
import { useReleases } from '../features/releases/release-store';
import { useUi } from '../lib/ui-store';
import { useAppStoreSettingsDialog } from '../features/app/app-store-settings-state';
import { apps } from './apps';
import { REPLY_PLAN } from './brief';
import { reviews } from './reviews';
import { RELEASE_PLAN } from './ship';
import { NOW } from './time';

/** ?update=available|downloading|ready shows the sidebar update card. */
export function updateStatus(state: string | null) {
  const version = '0.3.0';
  const release = {
    version,
    platform: 'darwin',
    arch: 'arm64',
    publishedAt: NOW,
    summary: 'Release notes in the app, mock mode and calmer update prompts.',
    downloadUrl: `https://github.com/DamilolaDami/daybreak-releases/releases/download/v${version}/Daybreak-${version}-arm64.dmg`,
    sha256: 'a'.repeat(64),
  };
  const checked = { currentVersion: '0.2.0', checkedAt: NOW };
  if (state === 'available' || state === 'ready') return { ...checked, state, release };
  if (state === 'downloading') return { ...checked, state, release, percent: 62 };
  return { ...checked, state: 'current' };
}

/**
 * Frame a screenshot from the address: ?view=app&app=fernly&tab=sales&agent=0
 * &theme=dark&bg=first-light. Written to the same browser storage the app
 * restores from, before the app starts.
 */
export function frameFromUrl() {
  syncStore();
  const q = new URLSearchParams(location.search);
  const app = apps.find((a) => a.name.toLowerCase().replace(/\s+/g, '') === q.get('app'));
  try {
    if (q.has('view') || app)
      localStorage.setItem(
        'daybreak.nav',
        JSON.stringify({
          view: q.get('view') ?? (app ? 'app' : 'brief'),
          selectedAppId: app?.id ?? null,
          appTab: q.get('tab') ?? 'overview',
          sidebarOpen: true,
          settingsSection: q.get('section') ?? 'general',
          returnView: 'brief',
        }),
      );
    if (q.has('agent'))
      localStorage.setItem('daybreak.agentOpen', q.get('agent') === '0' ? '0' : '1');
    if (q.has('theme')) localStorage.setItem('daybreak.theme', q.get('theme') ?? 'system');
    if (q.has('bg'))
      localStorage.setItem(
        'daybreak.appearance',
        JSON.stringify({
          version: 2,
          appearance: { ...DEFAULT_APPEARANCE, background: q.get('bg') },
        }),
      );
  } catch {
    // Storage blocked: the demo still opens on Today.
  }
}
// The UI store may already have read storage by now, so set it too.
function syncStore() {
  const q = new URLSearchParams(location.search);
  const app = apps.find((a) => a.name.toLowerCase().replace(/\s+/g, '') === q.get('app'));
  const view = q.get('view');
  const tab = q.get('tab');
  const theme = q.get('theme');
  useUi.setState({
    ...(view === 'brief' ||
    view === 'reviews' ||
    view === 'crashes' ||
    view === 'aso' ||
    view === 'activity'
      ? { view }
      : app
        ? { view: 'app' as const }
        : {}),
    ...(app ? { selectedAppId: app.id } : {}),
    ...(tab === 'overview' ||
    tab === 'builds' ||
    tab === 'sales' ||
    tab === 'aso' ||
    tab === 'reviews'
      ? { appTab: tab }
      : {}),
    ...(theme === 'light' || theme === 'dark' ? { theme } : {}),
  });
}
/** Opens a dialog named in the address once the app has drawn. */
export function openFromUrl() {
  const open = new URLSearchParams(location.search);
  setTimeout(() => {
    if (open.get('whatsnew') === '1') useReleases.getState().show('0.2.0');
    if (open.get('plan') === '1') useUi.getState().openPlan(REPLY_PLAN);
    if (open.get('plan') === 'release') useUi.getState().openPlan(RELEASE_PLAN);
    // ?appinfo=categories|ageRating opens that dialog for the app in ?app=.
    const section = open.get('appinfo');
    const app = apps.find((a) => a.name.toLowerCase().replace(/\s+/g, '') === open.get('app'));
    if (app && (section === 'categories' || section === 'ageRating'))
      useAppStoreSettingsDialog.getState().open(app.id, section);
    if (open.get('review') === '1') {
      const first = reviews[0];
      if (first) useUi.getState().openReview(first.id);
    }
    // A dialog focuses its first control; a screenshot shouldn't show that ring and tooltip.
    if (open.has('plan') || open.has('review') || open.has('whatsnew') || open.has('appinfo'))
      setTimeout(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }, 400);
  }, 600);
}
