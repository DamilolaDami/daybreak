import { beforeEach, expect, it, vi } from 'vitest';
const native = vi.hoisted(() => ({
  autoDownload: true,
  autoInstallOnAppQuit: true,
  allowDowngrade: true,
  allowPrerelease: true,
  logger: null,
  on: vi.fn(),
  removeListener: vi.fn(),
  checkForUpdates: vi.fn(),
  downloadUpdate: vi.fn(),
  quitAndInstall: vi.fn(),
}));
vi.mock('electron', () => ({ app: { isPackaged: true } }));
vi.mock('electron-updater', () => ({ default: { autoUpdater: native } }));
import { makeNativeUpdater } from './native-updater';
const file = { url: 'Daybreak-0.3.0-arm64.zip', sha512: `${'A'.repeat(86)}==` };
beforeEach(() => vi.clearAllMocks());
it('uses packaged configuration, defers installation until explicit restart, and downloads a matching archive', async () => {
  native.checkForUpdates.mockResolvedValue({ updateInfo: { version: '0.3.0', files: [file] } });
  native.downloadUpdate.mockResolvedValue([]);
  const updater = makeNativeUpdater();
  expect(native.autoDownload).toBe(false);
  expect(native.autoInstallOnAppQuit).toBe(false);
  expect(native.allowDowngrade).toBe(false);
  await updater.download('0.3.0', vi.fn());
  expect(native.downloadUpdate).toHaveBeenCalledOnce();
  expect(native.quitAndInstall).not.toHaveBeenCalled();
  updater.install();
  expect(native.quitAndInstall).toHaveBeenCalledOnce();
});
it.each([
  { version: '0.4.0', files: [file] },
  { version: '0.3.0', files: [{ ...file, url: 'https://other.example/app.zip' }] },
  { version: '0.3.0', files: [{ ...file, url: 'Daybreak-0.3.0-arm64.dmg' }] },
  { version: '0.3.0', files: [{ ...file, sha512: 'invalid' }] },
])('rejects mismatched, external or incomplete update metadata', async (updateInfo) => {
  native.checkForUpdates.mockResolvedValue({ updateInfo });
  await expect(makeNativeUpdater().download('0.3.0', vi.fn())).rejects.toThrow();
  expect(native.downloadUpdate).not.toHaveBeenCalled();
  expect(native.removeListener).toHaveBeenCalledWith('download-progress', expect.any(Function));
});
