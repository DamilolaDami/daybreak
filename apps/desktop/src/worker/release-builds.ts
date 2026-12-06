import {
  contract,
  ReleaseBuildsSchema,
  type BuildStore,
  type ReleaseBuild,
  type ReleaseBuilds,
  type App,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { SettingsRepo } from '@daybreak/db';
import { git } from '../shared/git';

/** How each app is built for each store (ADR 0023). Only the user sets it. */
const key = (appId: string) => `release.builds:${appId}`;
const EMPTY: ReleaseBuilds = { app_store: null, google_play: null };

export const releaseBuildsOf = (s: SettingsRepo, appId: string): ReleaseBuilds =>
  s.get(key(appId), ReleaseBuildsSchema) ?? EMPTY;

type Suggestion = { store: BuildStore; build: ReleaseBuild; source: string };

/** Build commands worth offering, from tracked files at HEAD. Never added automatically. */
export function suggestBuilds(files: string[]): Suggestion[] {
  const has = (p: string) => files.includes(p);
  const out: Suggestion[] = [];
  if (has('pubspec.yaml')) {
    if (files.some((f) => f.startsWith('ios/')))
      out.push({
        store: 'app_store',
        source: 'pubspec.yaml',
        build: {
          argv: ['flutter', 'build', 'ipa', '--release'],
          cwd: '',
          timeoutMinutes: 45,
          artifact: 'build/ios/ipa',
          copyFiles: [],
        },
      });
    if (files.some((f) => f.startsWith('android/')))
      out.push({
        store: 'google_play',
        source: 'pubspec.yaml',
        build: {
          argv: ['flutter', 'build', 'appbundle', '--release'],
          cwd: '',
          timeoutMinutes: 45,
          artifact: 'build/app/outputs/bundle/release',
          copyFiles: ['android/key.properties'],
        },
      });
    return out;
  }
  const gradle = ['', 'android/'].find(
    (d) => has(`${d}gradlew`) && (has(`${d}app/build.gradle`) || has(`${d}app/build.gradle.kts`)),
  );
  if (gradle !== undefined)
    out.push({
      store: 'google_play',
      source: `${gradle}gradlew`,
      build: {
        argv: ['./gradlew', 'bundleRelease'],
        cwd: gradle.replace(/\/$/, ''),
        timeoutMinutes: 45,
        artifact: `${gradle}app/build/outputs/bundle/release`,
        copyFiles: [],
      },
    });
  return out;
}

export function makeReleaseBuilds(deps: { settings: SettingsRepo; app(id: string): App | null }) {
  const appOf = (id: string) => {
    const app = deps.app(id);
    if (!app) throw appError('NOT_FOUND', 'This app is no longer in Daybreak.');
    return app;
  };
  return {
    'apps.releaseBuilds': async (raw: unknown) => {
      const { appId } = contract['apps.releaseBuilds'].input.parse(raw);
      const app = appOf(appId);
      const builds = releaseBuildsOf(deps.settings, appId);
      const files = app.repoPath
        ? await git(app.repoPath, ['ls-tree', '-r', '--name-only', 'HEAD'], {
            maxBuffer: 32 * 1024 * 1024,
          })
            .then((s) => s.split('\n').filter(Boolean))
            .catch(() => [])
        : [];
      return { builds, suggestions: suggestBuilds(files).filter((s) => !builds[s.store]) };
    },
    'apps.setReleaseBuild': (raw: unknown) => {
      const q = contract['apps.setReleaseBuild'].input.parse(raw);
      appOf(q.appId);
      const next = { ...releaseBuildsOf(deps.settings, q.appId), [q.store]: q.build };
      deps.settings.set(key(q.appId), ReleaseBuildsSchema.parse(next));
      return next;
    },
  };
}
