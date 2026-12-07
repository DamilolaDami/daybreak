import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface IpaVersion {
  version: string;
  buildNumber: string;
}

const run = (bin: string, args: string[], path: string) =>
  new Promise<string>((resolve, reject) =>
    execFile(bin, args, { env: { PATH: path }, timeout: 60_000 }, (err, out) =>
      err ? reject(err) : resolve(String(out)),
    ),
  );

/**
 * The version and build number inside a built .ipa, so a later step can find
 * exactly this build in App Store Connect. Best effort: null if the archive
 * can't be read, and the upload goes ahead anyway.
 */
export async function readIpaVersion(ipa: string, path: string): Promise<IpaVersion | null> {
  const dir = await mkdtemp(join(tmpdir(), 'daybreak-ipa-'));
  try {
    // unzip matches the pattern itself; no shell is involved.
    await run('unzip', ['-q', '-o', ipa, 'Payload/*.app/Info.plist', '-d', dir], path);
    const app = (await readdir(join(dir, 'Payload'))).find((n) => n.endsWith('.app'));
    if (!app) return null;
    const plist = join(dir, 'Payload', app, 'Info.plist');
    const key = async (k: string) =>
      (await run('plutil', ['-extract', k, 'raw', '-o', '-', plist], path)).trim();
    const version = await key('CFBundleShortVersionString');
    const buildNumber = await key('CFBundleVersion');
    return version && buildNumber ? { version, buildNumber } : null;
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
