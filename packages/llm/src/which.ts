import { execFile } from 'node:child_process';
import { accessSync, constants, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';

/**
 * Find a CLI the user's shell can see but this process may not.
 *
 * An app launched from Finder or the Dock inherits a bare system PATH, so
 * `claude` installed under nvm or npm-global is invisible. Same approach as
 * Mira (`crates/mira-acp/src/which.rs`): inherited PATH, then well-known
 * directories, then the login shell's PATH as a last resort. Cached.
 */

const HOME_BIN_DIRS = [
  '.local/bin',
  '.claude/local',
  '.npm-global/bin',
  '.npm-packages/bin',
  '.bun/bin',
  '.volta/bin',
  '.yarn/bin',
  '.config/yarn/global/node_modules/.bin',
  '.asdf/shims',
  '.local/share/mise/shims',
  'bin',
];

const SYSTEM_BIN_DIRS = [
  '/opt/homebrew/bin',
  '/usr/local/bin',
  '/usr/bin',
  '/bin',
  '/snap/bin',
  // ChatGPT for macOS bundles the Codex CLI (both layouts seen in the wild).
  '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin',
  '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS',
];

const SHELL_PROBE_TIMEOUT_MS = 3_000;

export function candidateDirs(opts: {
  home: string | null;
  inherited: string | undefined;
  fromShell: string | null;
  listDir?: (dir: string) => string[];
}): string[] {
  const out: string[] = [];
  const push = (d: string) => {
    if (d && !out.includes(d)) out.push(d);
  };
  const list =
    opts.listDir ??
    ((dir: string) => {
      try {
        return readdirSync(dir);
      } catch {
        return [];
      }
    });

  for (const d of (opts.inherited ?? '').split(delimiter)) push(d);
  if (opts.home) for (const rel of HOME_BIN_DIRS) push(join(opts.home, rel));
  for (const d of SYSTEM_BIN_DIRS) push(d);
  if (opts.home) {
    // nvm lives in .zshrc, which a non-interactive shell never reads, so
    // enumerate installed versions directly. Highest version first.
    const root = join(opts.home, '.nvm/versions/node');
    const versions = list(root).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const v of versions) push(join(root, v, 'bin'));
  }
  for (const d of (opts.fromShell ?? '').split(':')) push(d);
  return out;
}

function loginShellPath(): Promise<string | null> {
  const shell = process.env.SHELL;
  if (!shell || process.platform === 'win32') return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(
      shell,
      ['-ilc', 'printf "%s" "$PATH"'],
      { timeout: SHELL_PROBE_TIMEOUT_MS, env: { HOME: process.env.HOME ?? '' } },
      (err, stdout) => resolve(err ? null : (stdout.trim().split('\n').pop() ?? null)),
    );
  });
}

let cached: Promise<string> | null = null;

/** The PATH to search and to hand to spawned CLIs. Computed once. */
export function effectivePath(): Promise<string> {
  cached ??= loginShellPath().then((fromShell) =>
    candidateDirs({ home: homedir(), inherited: process.env.PATH, fromShell }).join(delimiter),
  );
  return cached;
}

function isExecutable(p: string): boolean {
  try {
    if (!statSync(p).isFile()) return false;
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve a command to a full path, or null. Call this at spawn time too, not
 * only when checking status: a check that passes followed by a spawn with a
 * bare PATH is exactly the bug Mira hit.
 */
export async function resolveCommand(name: string): Promise<string | null> {
  return (await resolveAllCommands(name))[0] ?? null;
}

/** Every executable with this name on the search path, in search order, deduped by real file. */
export async function resolveAllCommands(name: string): Promise<string[]> {
  if (isAbsolute(name)) return isExecutable(name) ? [name] : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const dir of (await effectivePath()).split(delimiter)) {
    const full = join(dir, name);
    if (!isExecutable(full)) continue;
    let real = full;
    try {
      real = realpathSync(full);
    } catch {
      // Keep the unresolved path.
    }
    if (seen.has(real)) continue;
    seen.add(real);
    out.push(full);
  }
  return out;
}

/** First "1.2.3"-style version in a CLI's `--version` output. */
export function parseVersion(text: string | null): string | null {
  return text?.match(/\d+\.\d+\.\d+(?:[-.][\w.]+)?/)?.[0] ?? null;
}

/** Compare two versions numerically, part by part. Pre-release tags are ignored. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[-+]/)[0]?.split('.').map(Number) ?? [];
  const pb = b.split(/[-+]/)[0]?.split('.').map(Number) ?? [];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
