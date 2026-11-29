import { expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({
  setName: vi.fn(),
  setAboutPanelOptions: vi.fn(),
  setIcon: vi.fn(),
  setApplicationMenu: vi.fn(),
}));
vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    setName: mock.setName,
    setAboutPanelOptions: mock.setAboutPanelOptions,
    getVersion: () => '0.2.0',
    getAppPath: () => '/daybreak',
    dock: { setIcon: mock.setIcon },
  },
  Menu: {
    setApplicationMenu: mock.setApplicationMenu,
    buildFromTemplate: (template: unknown) => template,
  },
}));
import { installAppMenu, setAppIdentity } from './app-identity';
it('preserves the existing profile identity while showing the Daybreak product name and version', () => {
  setAppIdentity();
  installAppMenu({ openSettings: vi.fn() });
  expect(mock.setName).toHaveBeenCalledWith('@daybreak/desktop');
  expect(mock.setAboutPanelOptions).toHaveBeenLastCalledWith({
    applicationName: 'Daybreak',
    applicationVersion: '0.2.0',
    iconPath: '/daybreak/resources/icon.png',
  });
  expect(mock.setIcon).toHaveBeenCalledWith('/daybreak/resources/icon.png');
});
