import { join } from 'node:path';
import { BrowserWindow, screen, shell } from 'electron';
import { APP_ORIGIN, devServerUrl, isSafeExternal } from '../security';

/**
 * The only way to make a window (AGENTS.md / spec "Electron hardening").
 * Every window gets the same locked-down webPreferences.
 */
export const isMac = process.platform === 'darwin';

/** Traffic lights sit over the sidebar; the renderer pads clear of them. */
const TRAFFIC_LIGHTS = { x: 18, y: 18 };

/**
 * Sidebar, page and agent panel side by side need room: open wide, but never
 * larger than the screen's usable area.
 */
const DEFAULT_SIZE = { width: 1560, height: 980 };

function defaultSize() {
  const work = screen.getPrimaryDisplay().workAreaSize;
  return {
    width: Math.min(DEFAULT_SIZE.width, work.width - 48),
    height: Math.min(DEFAULT_SIZE.height, work.height - 32),
  };
}

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    ...defaultSize(),
    minWidth: 900,
    minHeight: 580,
    show: false,
    title: 'Daybreak',
    // macOS: no title bar, and the window is see-through so the system
    // vibrancy material shows behind the sidebar (same approach as Mira's
    // `UnderWindowBackground`). The main column paints its own opaque card,
    // so body text never sits on the wallpaper.
    ...(isMac
      ? {
          titleBarStyle: 'hidden' as const,
          trafficLightPosition: TRAFFIC_LIGHTS,
          vibrancy: 'under-window' as const,
          visualEffectState: 'active' as const,
          backgroundColor: '#00000000',
        }
      : { backgroundColor: '#0f1012' }),
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: true,
    },
  });

  harden(win);
  win.once('ready-to-show', () => win.show());
  load(win);
  return win;
}

/** Same lockdown for every window: no navigation away, no webviews, no popups. */
function harden(win: BrowserWindow) {
  const dev = devServerUrl();
  const allowedOrigin = dev ? new URL(dev).origin : APP_ORIGIN;

  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(allowedOrigin)) e.preventDefault();
  });
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternal(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
}

/** The renderer; `surface` picks a smaller UI (the menu bar popover). */
function load(win: BrowserWindow, surface?: 'menubar') {
  const dev = devServerUrl();
  const base = dev ?? `${APP_ORIGIN}/index.html`;
  void win.loadURL(surface ? `${base}?surface=${surface}` : base);
}

export const MENU_BAR_SIZE = { width: 380, height: 560 };

/**
 * The Today brief under the menu bar icon: frameless, hidden from the Dock
 * and window list, and it hides itself when it loses focus, like a popover.
 */
export function createMenuBarWindow(): BrowserWindow {
  const win = new BrowserWindow({
    ...MENU_BAR_SIZE,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: 'Daybreak brief',
    ...(isMac
      ? {
          vibrancy: 'popover' as const,
          visualEffectState: 'active' as const,
          backgroundColor: '#00000000',
          roundedCorners: true,
        }
      : { backgroundColor: '#0f1012' }),
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
    },
  });
  if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  harden(win);
  load(win, 'menubar');
  return win;
}
