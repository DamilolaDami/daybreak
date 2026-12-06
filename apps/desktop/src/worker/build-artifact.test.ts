import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { copyIgnoredFiles, findArtifact, removeFiles, requireCommit } from './build-artifact';
import { suggestBuilds } from './release-builds';

const dirs: string[] = [];
const temp = async () => {
  const d = await mkdtemp(join(tmpdir(), 'daybreak-build-'));
  dirs.push(d);
  return d;
};
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});
const build = (artifact: string, copyFiles: string[] = []) => ({
  argv: ['flutter', 'build', 'ipa'],
  cwd: '',
  timeoutMinutes: 45,
  artifact,
  copyFiles,
});

describe('build artifacts', () => {
  it('picks the newest file of the store’s kind in the output folder', async () => {
    const root = await temp();
    await mkdir(join(root, 'build/ios/ipa'), { recursive: true });
    await writeFile(join(root, 'build/ios/ipa/old.ipa'), 'a');
    await writeFile(join(root, 'build/ios/ipa/new.ipa'), 'b');
    await writeFile(join(root, 'build/ios/ipa/notes.txt'), 'c');
    await utimes(join(root, 'build/ios/ipa/old.ipa'), 1, 1);
    expect(await findArtifact(root, build('build/ios/ipa'), 'app_store')).toBe(
      join(root, 'build/ios/ipa/new.ipa'),
    );
    await expect(findArtifact(root, build('build/ios/ipa'), 'google_play')).rejects.toThrow(
      /no \.aab at build\/ios\/ipa/,
    );
  });

  it('copies ignored files in for the build and removes them after', async () => {
    const repo = await temp();
    const root = await temp();
    await mkdir(join(repo, 'android'));
    await writeFile(join(repo, 'android/key.properties'), 'storePassword=x');
    const copied = await copyIgnoredFiles(repo, root, ['android/key.properties']);
    expect(await readFile(join(root, 'android/key.properties'), 'utf8')).toBe('storePassword=x');
    await removeFiles(copied);
    await expect(readFile(join(root, 'android/key.properties'))).rejects.toThrow();
    await expect(copyIgnoredFiles(repo, root, ['android/missing'])).rejects.toThrow(/isn’t a file/);
  });

  it('refuses to build when HEAD moved since approval', async () => {
    const root = await temp();
    const g = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
    g('init', '-q');
    g('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'one');
    const head = g('rev-parse', 'HEAD');
    await expect(requireCommit(root, head)).resolves.toBeUndefined();
    await expect(requireCommit(root, 'a'.repeat(40))).rejects.toThrow(/branch moved/);
  });
});

describe('suggestBuilds', () => {
  it('offers Flutter builds for each platform folder, and Gradle for native Android', () => {
    expect(
      suggestBuilds(['pubspec.yaml', 'ios/Runner/Info.plist', 'android/app/build.gradle']).map(
        (s) => [s.store, s.build.argv.join(' '), s.build.artifact],
      ),
    ).toEqual([
      ['app_store', 'flutter build ipa --release', 'build/ios/ipa'],
      ['google_play', 'flutter build appbundle --release', 'build/app/outputs/bundle/release'],
    ]);
    expect(suggestBuilds(['gradlew', 'app/build.gradle.kts'])[0]?.build).toMatchObject({
      argv: ['./gradlew', 'bundleRelease'],
      cwd: '',
      artifact: 'app/build/outputs/bundle/release',
    });
    expect(suggestBuilds(['Package.swift'])).toEqual([]);
  });
});
