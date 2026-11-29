import { join } from 'node:path';
import { app, Menu, type MenuItemConstructorOptions } from 'electron';

export const APP_NAME = 'Daybreak';

/**
 * Call before `app.whenReady()`. The internal app name stays
 * `@daybreak/desktop` on purpose: macOS keeps safeStorage's key in a Keychain
 * item named "<app name> Safe Storage", and `userData` is named after it too,
 * so renaming would lock the user out of every saved store key. "Daybreak" is
 * what people see: the menus below, the About panel and the app bundle.
 */
export function setAppIdentity() {
  // Packaging uses productName for the display name; keep the preexisting
  // profile and Keychain service so upgrading does not strand saved keys.
  app.setName('@daybreak/desktop');
  app.setAboutPanelOptions({ applicationName: APP_NAME, applicationVersion: app.getVersion() });
}

/** The standard menus, with Daybreak's name in the app menu. */
export function installAppMenu(opts: { openSettings(): void }) {
  const iconPath = app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(app.getAppPath(), 'resources/icon.png');
  app.dock?.setIcon(iconPath);
  app.setAboutPanelOptions({
    applicationName: APP_NAME,
    applicationVersion: app.getVersion(),
    iconPath,
  });
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: APP_NAME,
            submenu: [
              { role: 'about' as const, label: `About ${APP_NAME}` },
              { type: 'separator' as const },
              { label: 'Settings…', accelerator: 'Cmd+,', click: opts.openSettings },
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const, label: `Hide ${APP_NAME}` },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const, label: `Quit ${APP_NAME}` },
            ],
          },
        ]
      : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
