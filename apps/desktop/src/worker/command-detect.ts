import type { CommandSuggestion } from '@daybreak/contracts';
import { git } from '../shared/git';

/**
 * Commands worth offering for a repo, found from its tracked files at HEAD
 * (ADR 0022). Checks (analyze, lint, tests, listing schemes) are suggested as
 * "Runs without asking"; builds and fastlane lanes always ask first. The user
 * still has to add each one.
 */
const SKIP = /(^|\/)(node_modules|Pods|\.symlinks|build|vendor|\.git)\//;
const MAX_SUGGESTIONS = 24;

const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const depth = (dir: string) => (dir ? dir.split('/').length : 0);
/** The shallowest folders holding a file with this name, at most `n`. */
const foldersWith = (files: string[], name: string, n = 2) =>
  [...new Set(files.filter((f) => f === name || f.endsWith(`/${name}`)).map(dirOf))]
    .sort((a, b) => depth(a) - depth(b) || a.localeCompare(b))
    .slice(0, n);
const where = (dir: string) => (dir ? ` (${dir})` : '');

export async function suggestCommands(
  files: string[],
  read: (path: string) => Promise<string | null>,
): Promise<CommandSuggestion[]> {
  const tracked = files.filter((f) => !SKIP.test(f));
  const has = (path: string) => tracked.includes(path);
  const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);
  const out: CommandSuggestion[] = [];
  const add = (
    s: Omit<CommandSuggestion, 'timeoutMinutes' | 'env'> & { timeoutMinutes?: number },
  ) => out.push({ timeoutMinutes: 10, env: {}, ...s, label: s.label.slice(0, 60) });

  for (const dir of foldersWith(tracked, 'pubspec.yaml')) {
    const pubspec = (await read(join(dir, 'pubspec.yaml'))) ?? '';
    const tool = /sdk:\s*flutter/.test(pubspec) ? 'flutter' : 'dart';
    const source = join(dir, 'pubspec.yaml');
    add({ label: `Analyze${where(dir)}`, argv: [tool, 'analyze'], cwd: dir, mode: 'auto', source });
    if (tracked.some((f) => f.startsWith(join(dir, 'test/'))))
      add({ label: `Tests${where(dir)}`, argv: [tool, 'test'], cwd: dir, mode: 'auto', source });
  }

  for (const dir of foldersWith(tracked, 'gradlew', 1)) {
    const source = join(dir, 'gradlew');
    const s = { cwd: dir, source };
    add({
      ...s,
      label: 'Android lint',
      argv: ['./gradlew', 'lint'],
      mode: 'auto',
      timeoutMinutes: 15,
    });
    add({
      ...s,
      label: 'Android unit tests',
      argv: ['./gradlew', 'test'],
      mode: 'auto',
      timeoutMinutes: 20,
    });
    add({
      ...s,
      label: 'Android debug build',
      argv: ['./gradlew', 'assembleDebug'],
      mode: 'ask',
      timeoutMinutes: 20,
    });
  }

  // Xcode bundles are folders; tracked files sit inside them.
  const bundles = [
    ...new Set(
      tracked
        .map((f) => /^(.*?[^/]+\.(xcworkspace|xcodeproj))\//.exec(f)?.[1])
        .filter((b): b is string => !!b && !/\.xcodeproj\/.*\.xcworkspace$/.test(b)),
    ),
  ];
  const workspace = bundles.find((b) => b.endsWith('.xcworkspace'));
  const xcode = workspace ?? bundles.find((b) => b.endsWith('.xcodeproj'));
  if (xcode) {
    const dir = dirOf(xcode);
    const name = xcode.slice(dir ? dir.length + 1 : 0);
    add({
      label: 'Xcode schemes',
      argv: ['xcodebuild', '-list', workspace ? '-workspace' : '-project', name],
      cwd: dir,
      mode: 'auto',
      source: xcode,
      timeoutMinutes: 5,
    });
  }

  for (const dir of foldersWith(tracked, 'Package.swift', 1)) {
    const source = join(dir, 'Package.swift');
    add({
      label: `Swift tests${where(dir)}`,
      argv: ['swift', 'test'],
      cwd: dir,
      mode: 'auto',
      source,
      timeoutMinutes: 20,
    });
  }

  for (const dir of foldersWith(tracked, 'package.json', 1)) {
    let scripts: Record<string, unknown> = {};
    try {
      const pkg: unknown = JSON.parse((await read(join(dir, 'package.json'))) ?? '{}');
      const s = pkg && typeof pkg === 'object' && 'scripts' in pkg ? pkg.scripts : null;
      if (s && typeof s === 'object') scripts = s as Record<string, unknown>;
    } catch {
      // Not valid JSON: nothing to suggest from it.
    }
    const pm = has(join(dir, 'pnpm-lock.yaml'))
      ? 'pnpm'
      : has(join(dir, 'yarn.lock'))
        ? 'yarn'
        : has(join(dir, 'bun.lock')) || has(join(dir, 'bun.lockb'))
          ? 'bun'
          : 'npm';
    for (const script of ['lint', 'typecheck', 'test'])
      if (typeof scripts[script] === 'string')
        add({
          label: `${pm} run ${script}${where(dir)}`,
          argv: [pm, 'run', script],
          cwd: dir,
          mode: 'auto',
          source: join(dir, 'package.json'),
        });
  }

  for (const fastfile of tracked.filter((f) => /(^|\/)fastlane\/Fastfile$/.test(f)).slice(0, 2)) {
    const dir = dirOf(dirOf(fastfile));
    const bundler = has(join(dir, 'Gemfile'));
    for (const lane of fastlaneLanes((await read(fastfile)) ?? '').slice(0, 8))
      add({
        label: `fastlane ${lane.join(' ')}`,
        argv: [...(bundler ? ['bundle', 'exec'] : []), 'fastlane', ...lane],
        cwd: dir,
        mode: 'ask',
        source: fastfile,
        timeoutMinutes: 30,
      });
  }
  return out.slice(0, MAX_SUGGESTIONS);
}

/** Public lanes as fastlane argv, with their platform: ["ios", "beta"]. */
export function fastlaneLanes(fastfile: string): string[][] {
  const lanes: string[][] = [];
  let platform: string | null = null;
  for (const line of fastfile.split('\n')) {
    const p = /^\s*platform\s+:(\w+)\s+do\b/.exec(line);
    if (p?.[1]) platform = p[1];
    else if (/^end\b/.test(line)) platform = null;
    const l = /^\s*lane\s+:(\w+)/.exec(line);
    if (l?.[1]) lanes.push(platform ? [platform, l[1]] : [l[1]]);
  }
  return lanes;
}

/** Suggestions for the repo at `repo`, read through git at HEAD. */
export async function suggestForRepo(repo: string): Promise<CommandSuggestion[]> {
  const list = await git(repo, ['ls-tree', '-r', '--name-only', 'HEAD'], {
    maxBuffer: 32 * 1024 * 1024,
  });
  const files = list.split('\n').filter(Boolean).slice(0, 100_000);
  return suggestCommands(files, (path) =>
    git(repo, ['show', `HEAD:${path}`], { maxBuffer: 512 * 1024 }).catch(() => null),
  );
}
