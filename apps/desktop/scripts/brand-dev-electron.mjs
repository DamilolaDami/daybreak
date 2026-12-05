// Give macOS a real Daybreak bundle identity without modifying the shared
// Electron dependency. app.setName only controls the profile/Keychain name.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  constants,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const NAME = 'Daybreak';
const ID = 'dev.daybreak.desktop';

/** A content-keyed bundle also avoids changing an executable that's running. */
export function prepareDevElectron() {
  const electron = require('electron');
  if (process.platform !== 'darwin') return electron;
  const source = join(dirname(require.resolve('electron/package.json')), 'dist', 'Electron.app');
  const icon = fileURLToPath(new URL('../resources/icon.icns', import.meta.url));
  const fingerprint = createHash('sha256')
    .update(readFileSync(fileURLToPath(import.meta.url)))
    .update(readFileSync(join(source, 'Contents/Info.plist')))
    .update(readFileSync(icon))
    .update(process.arch)
    .digest('hex')
    .slice(0, 16);
  const cache = fileURLToPath(
    new URL(`../../../node_modules/.cache/daybreak-electron/${fingerprint}/`, import.meta.url),
  );
  const bundle = join(cache, `${NAME}.app`);
  const executable = join(bundle, 'Contents/MacOS/Electron');
  if (existsSync(executable)) return executable;
  mkdirSync(cache, { recursive: true });
  const temporary = join(cache, `Daybreak-${process.pid}.app`);
  cpSync(source, temporary, {
    recursive: true,
    mode: constants.COPYFILE_FICLONE,
    verbatimSymlinks: true,
  });
  const contents = join(temporary, 'Contents');
  const plist = join(contents, 'Info.plist');
  const set = (path, key, value) =>
    execFileSync('plutil', ['-replace', key, '-string', value, path]);
  set(plist, 'CFBundleName', NAME);
  set(plist, 'CFBundleDisplayName', NAME);
  set(plist, 'CFBundleIdentifier', ID);
  // Electron uses the executable basename to detect development mode.
  set(plist, 'CFBundleExecutable', 'Electron');
  set(plist, 'CFBundleIconFile', 'daybreak.icns');
  copyFileSync(icon, join(contents, 'Resources/daybreak.icns'));
  const frameworks = join(contents, 'Frameworks');
  for (const entry of readdirSync(frameworks)) {
    if (!entry.startsWith('Electron Helper') || !entry.endsWith('.app')) continue;
    const helperPlist = join(frameworks, entry, 'Contents/Info.plist');
    const oldId = execFileSync('plutil', ['-extract', 'CFBundleIdentifier', 'raw', helperPlist], {
      encoding: 'utf8',
    }).trim();
    set(helperPlist, 'CFBundleIdentifier', oldId.replace('com.github.Electron', ID));
    set(helperPlist, 'CFBundleDisplayName', entry.replace('Electron', NAME).replace(/\.app$/, ''));
  }
  // Local ad-hoc signing makes the modified development bundle consistent.
  // Release signing remains entirely owned by electron-builder.
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', temporary], { stdio: 'pipe' });
  renameSync(temporary, bundle);
  return executable;
}
