import { execFile } from 'node:child_process';
import { z } from 'zod';
import { appError } from '@daybreak/core';
import { effectivePath, resolveCommand } from '@daybreak/llm';

/**
 * The GitHub CLI the user is already signed in to (`gh auth login`), so
 * Daybreak never stores a GitHub token. Run with no shell and a small
 * environment: gh reads its own login from HOME. Used by main (status) and
 * by the worker's plan executor (creating issues after approval).
 */
const KEEP = ['HOME', 'USER', 'LOGNAME', 'LANG', 'TMPDIR', 'XDG_CONFIG_HOME', 'GH_CONFIG_DIR'];

export async function gh(args: string[], opts: { timeoutMs?: number; input?: string } = {}) {
  const bin = await resolveCommand('gh');
  if (!bin)
    throw appError(
      'NOT_FOUND',
      'The GitHub CLI isn’t installed. Install it (brew install gh) and run gh auth login.',
    );
  const env: Record<string, string> = {
    PATH: await effectivePath(),
    GH_PROMPT_DISABLED: '1',
    GH_NO_UPDATE_NOTIFIER: '1',
    NO_COLOR: '1',
  };
  for (const k of KEEP) if (process.env[k]) env[k] = process.env[k] ?? '';
  return new Promise<string>((resolve, reject) => {
    const child = execFile(
      bin,
      args,
      { env, timeout: opts.timeoutMs ?? 30_000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (!err) return resolve(stdout);
        const line = String(stderr).trim().split('\n').at(-1) ?? '';
        reject(
          appError(
            /auth login|not logged/i.test(String(stderr)) ? 'AUTH_EXPIRED' : 'PROVIDER_ERROR',
            /auth login|not logged/i.test(String(stderr))
              ? 'The GitHub CLI isn’t signed in. Run gh auth login in a terminal.'
              : `GitHub CLI: ${line.slice(0, 200) || 'failed'}`,
          ),
        );
      },
    );
    if (opts.input !== undefined) child.stdin?.end(opts.input);
  });
}

/** "owner/name" from a GitHub remote URL, or null for any other host. */
export function githubRepoOf(remote: string): string | null {
  const m =
    /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      remote.trim(),
    );
  return m ? `${m[1]}/${m[2]}` : null;
}

export const GithubRepoSchema = z.string().regex(/^[\w.-]+\/[\w.-]+$/);

/** Stop review text from pinging people or closing issues when it lands in GitHub. */
export const quietMarkdown = (text: string) =>
  text
    .replace(/@(?=[\w-])/g, '@​')
    .replace(/#(?=\d)/g, '#​')
    .replace(/\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\b(?=\s+#)/gi, '$1​');
