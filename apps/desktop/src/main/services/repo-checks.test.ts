import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { iosRepoChecks } from './repo-checks';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function repo(files: Record<string, string>) {
  const r = mkdtempSync(join(tmpdir(), 'daybreak-checks-'));
  dirs.push(r);
  execFileSync('git', ['init', '-q', r]);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(r, path)), { recursive: true });
    writeFileSync(join(r, path), text);
  }
  return r;
}

const plist = (entries: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>${entries}</dict></plist>\n`;

it('finds empty permission prompts and a missing privacy manifest', async () => {
  const r = repo({
    'ios/Runner/Info.plist': plist(
      '<key>NSCameraUsageDescription</key>\n<string></string><key>NSPhotoLibraryUsageDescription</key><string>To attach photos</string><key>NSLocationWhenInUseUsageDescription</key><string/>',
    ),
    // Pods and tests don't ship as the app's prompts.
    'ios/Pods/Thing/Info.plist': plist('<key>NSMicrophoneUsageDescription</key><string></string>'),
    'ios/RunnerTests/Info.plist': plist('<key>NSContactsUsageDescription</key><string></string>'),
  });
  const byId = Object.fromEntries((await iosRepoChecks(r)).map((c) => [c.id, c]));
  expect(byId.usageStrings).toMatchObject({
    status: 'missing',
    detail: expect.stringContaining(
      'NSCameraUsageDescription, NSLocationWhenInUseUsageDescription.',
    ),
  });
  expect(byId.usageStrings?.detail).not.toContain('Microphone');
  expect(byId.usageStrings?.detail).not.toContain('Contacts');
  expect(byId.privacyManifest?.status).toBe('warning');
});

it('passes a project with reasons and a manifest', async () => {
  const r = repo({
    'App/Info.plist': plist('<key>NSCameraUsageDescription</key><string>Scan receipts</string>'),
    'App/PrivacyInfo.xcprivacy': plist(''),
  });
  expect((await iosRepoChecks(r)).map((c) => c.status)).toEqual(['ok', 'ok']);
});

it('says nothing for a folder with no iOS project', async () => {
  expect(await iosRepoChecks(repo({ 'android/app/build.gradle': '' }))).toEqual([]);
});
