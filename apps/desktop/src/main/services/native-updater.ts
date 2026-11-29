import { app } from 'electron';
import updater from 'electron-updater';
import { z } from 'zod';

/** electron-updater owns ZIP checksums and Squirrel.Mac's code-signature check. */
export function makeNativeUpdater() {
  const { autoUpdater } = updater;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.allowPrerelease = false;
  // Do not log remote responses or native error objects into the application log.
  autoUpdater.logger = null;
  let failed = () => undefined;
  autoUpdater.on('error', () => failed());
  return {
    supported: app.isPackaged,
    onError(handler: () => undefined) {
      failed = handler;
    },
    async download(version: string, progress: (percent: number) => void) {
      const listener = (raw: unknown) => {
        const parsed = z.object({ percent: z.number().finite() }).safeParse(raw);
        if (parsed.success) progress(parsed.data.percent);
      };
      autoUpdater.on('download-progress', listener);
      try {
        const result: unknown = await autoUpdater.checkForUpdates();
        const artifact = z.enum([`Daybreak-${version}-arm64.zip`, `Daybreak-${version}-arm64.dmg`]);
        const checked = z
          .object({
            updateInfo: z.object({
              version: z.literal(version),
              files: z
                .array(
                  z.object({ url: artifact, sha512: z.string().regex(/^[A-Za-z0-9+/]{86}==$/) }),
                )
                .min(1)
                .max(2),
            }),
          })
          .parse(result);
        if (!checked.updateInfo.files.some((file) => file.url.endsWith('.zip')))
          throw new Error('Missing signed app archive');
        await autoUpdater.downloadUpdate();
      } finally {
        autoUpdater.removeListener('download-progress', listener);
      }
    },
    install() {
      autoUpdater.quitAndInstall();
    },
  };
}
