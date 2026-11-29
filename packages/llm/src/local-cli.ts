import { execFile } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compareVersions, effectivePath, parseVersion, resolveAllCommands } from './which';

/**
 * Local agent CLIs the user already signed in to (AGENTS.md §6). Daybreak uses
 * them as text models only: most restrictive mode, empty cwd, no tools.
 */
export type LocalCli = 'claude' | 'codex';

export interface LocalCliStatus {
  cli: LocalCli;
  installed: boolean;
  path: string | null;
  version: string | null;
  signedIn: boolean | null;
  billing: 'subscription' | 'api' | 'unknown';
  loginCommand: string;
}

const LOGIN: Record<LocalCli, string> = { claude: 'claude auth login', codex: 'codex login' };

/** Keep only what a child needs. Never forward Daybreak's own secrets. */
const ENV_ALLOW = ['HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'TMPDIR', 'TERM'];

export async function childEnv(extra: Record<string, string> = {}): Promise<NodeJS.ProcessEnv> {
  const env: NodeJS.ProcessEnv = {};
  for (const k of ENV_ALLOW) if (process.env[k]) env[k] = process.env[k];
  env.PATH = await effectivePath();
  return { ...env, ...extra };
}

function run(file: string, args: string[], timeoutMs = 5_000): Promise<string | null> {
  return childEnv().then(
    (env) =>
      new Promise((resolve) => {
        // Some CLIs (`codex login status`) print to stderr, so read both.
        execFile(file, args, { timeout: timeoutMs, env }, (err, stdout, stderr) =>
          resolve(err ? null : `${stdout}${stderr}`.trim()),
        );
      }),
  );
}

export function parseClaudeAuth(
  stdout: string | null,
): Pick<LocalCliStatus, 'signedIn' | 'billing'> {
  if (!stdout) return { signedIn: null, billing: 'unknown' };
  try {
    const v = JSON.parse(stdout) as Record<string, unknown>;
    const signedIn = v.loggedIn === true || typeof v.email === 'string';
    const method = String(v.authMethod ?? v.subscriptionType ?? '').toLowerCase();
    const billing = method.includes('api') ? 'api' : signedIn ? 'subscription' : 'unknown';
    return { signedIn, billing };
  } catch {
    return { signedIn: null, billing: 'unknown' };
  }
}

export function parseCodexLogin(
  stdout: string | null,
): Pick<LocalCliStatus, 'signedIn' | 'billing'> {
  if (!stdout) return { signedIn: null, billing: 'unknown' };
  const s = stdout.toLowerCase();
  if (s.includes('not logged in')) return { signedIn: false, billing: 'unknown' };
  if (s.includes('api key')) return { signedIn: true, billing: 'api' };
  if (s.includes('chatgpt') || s.includes('logged in'))
    return { signedIn: true, billing: 'subscription' };
  return { signedIn: null, billing: 'unknown' };
}

/**
 * Every installed copy, newest first. People often have more than one (an old
 * global npm install next to a newer nvm one), and the first on PATH can be a
 * stale copy that lacks the flags we pass.
 */
export async function findLocalCli(
  cli: LocalCli,
): Promise<{ path: string; version: string | null }[]> {
  const found = await Promise.all(
    (await resolveAllCommands(cli)).map(async (path) => ({
      path,
      version: parseVersion(await run(path, ['--version'])),
    })),
  );
  return found.sort((a, b) =>
    a.version && b.version
      ? compareVersions(b.version, a.version)
      : a.version
        ? -1
        : b.version
          ? 1
          : 0,
  );
}

/** The copy to run: the newest installed version. */
export async function newestLocalCli(cli: LocalCli): Promise<string | null> {
  return (await findLocalCli(cli))[0]?.path ?? null;
}

/** Side-effect-free probe: `--version` and the CLI's own auth status. */
export async function probeLocalCli(cli: LocalCli): Promise<LocalCliStatus> {
  const best = (await findLocalCli(cli))[0];
  const path = best?.path ?? null;
  const base = { cli, path, loginCommand: LOGIN[cli] };
  if (!best)
    return { ...base, installed: false, version: null, signedIn: null, billing: 'unknown' };

  const version = best.version;
  const auth =
    cli === 'claude'
      ? parseClaudeAuth(await run(best.path, ['auth', 'status']))
      : parseCodexLogin(await run(best.path, ['login', 'status']));
  return { ...base, installed: true, version, ...auth };
}

/**
 * argv for one read-only Claude Code turn over stream-json. Default permission
 * mode with every tool disallowed: any permission request is denied.
 */
export function claudeArgs(opts: { model?: string; resume?: string }): string[] {
  const args = [
    '-p',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose',
    '--permission-mode',
    'default',
    '--disallowedTools',
    'Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch',
  ];
  if (opts.model) args.push('--model', opts.model);
  if (opts.resume) args.push('--resume', opts.resume);
  return args;
}

export const codexArgs = (): string[] => ['app-server'];

/** Every CLI run gets a fresh empty directory, never the user's repo. */
export const sandboxCwd = () => mkdtemp(join(tmpdir(), 'daybreak-cli-'));
