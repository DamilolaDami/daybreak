import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ReadinessCheck } from '@daybreak/contracts';
import { git } from '../../shared/git';

const SKIP =
  /(^|\/)(Pods|node_modules|build|DerivedData|\.symlinks|[^/]*Tests?)\/|\.(framework|bundle|xcframework)\//;
const EMPTY_USAGE =
  /<key>\s*(NS\w+UsageDescription)\s*<\/key>\s*(?:<string>\s*<\/string>|<string\s*\/>)/g;

/**
 * Checks Apple runs on the uploaded binary that the code folder can answer
 * before a build: a privacy manifest, and no empty permission prompts
 * (an empty NS…UsageDescription is an automatic rejection). Reads the
 * working tree; empty for a folder with no iOS project.
 */
export async function iosRepoChecks(repoPath: string): Promise<ReadinessCheck[]> {
  const out = await git(repoPath, [
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    '*Info.plist',
    '*PrivacyInfo.xcprivacy',
  ]).catch(() => '');
  const files = out.split('\0').filter((f) => f && !SKIP.test(f));
  const plists = files.filter((f) => f.endsWith('Info.plist')).slice(0, 20);
  if (!plists.length) return [];

  const empty = new Set<string>();
  for (const f of plists) {
    const text = await readFile(join(repoPath, f), 'utf8').catch(() => '');
    if (!text.trimStart().startsWith('<')) continue; // binary or unreadable
    for (const m of text.matchAll(EMPTY_USAGE)) if (m[1]) empty.add(m[1]);
  }
  const manifest = files.some((f) => f.endsWith('PrivacyInfo.xcprivacy'));
  return [
    manifest
      ? {
          id: 'privacyManifest',
          label: 'Privacy manifest',
          status: 'ok',
          detail: 'PrivacyInfo.xcprivacy is in the project.',
          fix: null,
        }
      : {
          id: 'privacyManifest',
          label: 'Privacy manifest',
          status: 'warning',
          detail:
            'No PrivacyInfo.xcprivacy in the code folder. Apple rejects uploads that use APIs like UserDefaults without one; add it in Xcode (File → New → File → App Privacy).',
          fix: 'user',
        },
    empty.size
      ? {
          id: 'usageStrings',
          label: 'Permission prompts',
          status: 'missing',
          detail: `Empty in Info.plist: ${[...empty].join(', ')}. Apple rejects a permission prompt with no reason; write one for each.`,
          fix: 'user',
        }
      : {
          id: 'usageStrings',
          label: 'Permission prompts',
          status: 'ok',
          detail: 'Every permission prompt has a reason.',
          fix: null,
        },
  ];
}
