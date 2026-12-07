import { execFile } from 'node:child_process';
import { appError } from '@daybreak/core';

/**
 * Run git with a minimal environment (none of Daybreak's secrets) and with
 * repo-configured programs switched off: no hooks, no fsmonitor, no pager,
 * no credential prompts. Used by main (reads) and the worker (approved plans).
 */
export function git(
  cwd: string,
  args: string[],
  opts: { maxBuffer?: number; timeout?: number; network?: boolean } = {},
): Promise<string> {
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin',
    HOME: process.env.HOME ?? '',
    LANG: 'C',
    GIT_TERMINAL_PROMPT: '0',
    GIT_PAGER: 'cat',
  };
  // A push uses the user's own SSH agent or credential helper; nothing of ours.
  if (opts.network && process.env.SSH_AUTH_SOCK) env.SSH_AUTH_SOCK = process.env.SSH_AUTH_SOCK;
  const safe = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false'];
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      ['-C', cwd, ...safe, ...args],
      { env, maxBuffer: opts.maxBuffer ?? 4 * 1024 * 1024, timeout: opts.timeout ?? 15_000 },
      (err, stdout, stderr) => {
        if (!err) return resolve(stdout);
        const line = String(stderr).trim().split('\n').at(-1) ?? '';
        reject(Object.assign(new Error(line || err.message), { gitExit: err.code }));
      },
    );
  });
}

/** git's last stderr line as a user-facing error. */
export const gitError = (err: unknown, fallback: string) =>
  appError(
    'INVALID_INPUT',
    err instanceof Error && err.message ? `${fallback} (${err.message})` : fallback,
  );
