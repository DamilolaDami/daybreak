import { app, Menu, nativeImage, screen, Tray, type BrowserWindow } from 'electron';
import type { AppEvent, DailyBrief } from '@daybreak/contracts';
import { needsOf, popoverPosition, trayGlyph } from './services/menu-bar';
import { createMenuBarWindow, MENU_BAR_SIZE } from './windows/create-window';

export interface MenuBarDeps {
  brief(): Promise<DailyBrief | null>;
  open(): void;
  /** Turn the setting off (the user hid it from its own menu). */
  hide(): Promise<unknown>;
}

/**
 * The brief in the menu bar: a sun icon with the count of things waiting.
 * Clicking it opens a popover window that shows the Today brief itself;
 * right-clicking gives the few app-level actions as a native menu.
 */
export function makeMenuBar(deps: MenuBarDeps) {
  let tray: Tray | null = null;
  let popover: BrowserWindow | null = null;
  // A click on the icon blurs the popover first; don't reopen it in the same breath.
  let hiddenAt = 0;

  const icon = () => {
    const img = nativeImage.createFromBitmap(trayGlyph(36), {
      width: 36,
      height: 36,
      scaleFactor: 2,
    });
    img.setTemplateImage(true);
    return img;
  };

  const actions = () =>
    Menu.buildFromTemplate([
      { label: 'Open Daybreak', click: () => deps.open() },
      { type: 'separator' },
      { label: 'Hide from the menu bar', click: () => void deps.hide() },
      { label: 'Quit Daybreak', click: () => app.quit() },
    ]);

  function hidePopover() {
    if (popover?.isVisible()) {
      popover.hide();
      hiddenAt = Date.now();
    }
  }

  function showPopover() {
    if (!tray) return;
    if (!popover || popover.isDestroyed()) {
      popover = createMenuBarWindow();
      popover.on('blur', hidePopover);
    }
    const bounds = tray.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    popover.setPosition(...popoverPosition(bounds, area, MENU_BAR_SIZE));
    popover.show();
    popover.focus();
  }

  function toggle() {
    if (popover?.isVisible()) hidePopover();
    else if (Date.now() - hiddenAt > 250) showPopover();
  }

  async function update() {
    if (!tray) return;
    const brief = await deps.brief().catch(() => null);
    if (!tray) return;
    const needs = brief ? needsOf(brief) : 0;
    // The count sits beside the icon on macOS; elsewhere the tooltip carries it.
    if (process.platform === 'darwin') tray.setTitle(needs > 0 ? String(needs) : '');
    tray.setToolTip(brief ? `Daybreak: ${brief.headline}` : 'Daybreak');
  }

  return {
    /** Show or remove the icon to match the setting. */
    async setEnabled(on: boolean) {
      if (on && !tray) {
        tray = new Tray(icon());
        tray.on('click', toggle);
        tray.on('right-click', () => tray?.popUpContextMenu(actions()));
        await update();
      } else if (!on && tray) {
        this.destroy();
      }
    },
    hidePopover,
    onEvent(e: AppEvent) {
      if (e.type === 'brief.ready' || e.type === 'plans.changed' || e.type === 'worker.ready')
        void update();
    },
    destroy() {
      popover?.destroy();
      popover = null;
      tray?.destroy();
      tray = null;
    },
  };
}
