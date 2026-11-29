// In development macOS takes the bold app-menu title and the Dock name from
// the Electron.app bundle's Info.plist ("Electron"), not from app.setName.
// Rename the local dev copy of Electron so it reads "Daybreak". Packaged
// builds get their name from the packager and don't need this.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const NAME = 'Daybreak';

if (process.platform === 'darwin') {
  const require = createRequire(import.meta.url);
  const root = dirname(require.resolve('electron/package.json'));
  const plist = join(root, 'dist', 'Electron.app', 'Contents', 'Info.plist');
  if (existsSync(plist)) {
    const icon = fileURLToPath(new URL('../resources/icon.icns', import.meta.url));
    if (existsSync(icon)) {
      copyFileSync(
        icon,
        join(root, 'dist', 'Electron.app', 'Contents', 'Resources', 'daybreak.icns'),
      );
      execFileSync('plutil', ['-replace', 'CFBundleIconFile', '-string', 'daybreak.icns', plist]);
    }
    for (const key of ['CFBundleName', 'CFBundleDisplayName']) {
      execFileSync('plutil', ['-replace', key, '-string', NAME, plist]);
    }
  }
}
