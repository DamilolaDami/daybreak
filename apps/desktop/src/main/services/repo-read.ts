import { RepoPathSchema } from '@daybreak/agent';
import { appError } from '@daybreak/core';
import { git, gitError } from '../../shared/git';

/**
 * Read-only access to an app's linked repo, always at HEAD: tracked files
 * only, through git, so nothing outside the repo (or untracked secrets like
 * .env files that aren't committed) is ever read. Fixes are based on the
 * same commit, so what the agent reads is what the plan edits.
 */
const MAX_FILE_BYTES = 512 * 1024;
const MAX_LINES = 400;

export async function headSha(repo: string): Promise<string> {
  try {
    return (await git(repo, ['rev-parse', '--verify', 'HEAD'])).trim();
  } catch (err) {
    throw gitError(err, `${repo} isn’t a git repository with at least one commit`);
  }
}

function checkPath(path: string): string {
  const r = RepoPathSchema.safeParse(path);
  if (!r.success) throw appError('INVALID_INPUT', 'Use a path relative to the repo root.');
  return r.data;
}

/** A tracked text file at HEAD, or a clear error. */
export async function fileAtHead(repo: string, path: string): Promise<string> {
  const p = checkPath(path);
  const size = await git(repo, ['cat-file', '-s', `HEAD:${p}`]).catch(() => null);
  if (size === null) throw appError('NOT_FOUND', `${p} isn’t a tracked file in the last commit.`);
  if (Number(size) > MAX_FILE_BYTES) throw appError('INVALID_INPUT', `${p} is too large to read.`);
  const text = await git(repo, ['show', `HEAD:${p}`], { maxBuffer: MAX_FILE_BYTES * 2 });
  if (text.includes('\0')) throw appError('INVALID_INPUT', `${p} is a binary file.`);
  return text;
}

/** Case-insensitive literal search over tracked text files at HEAD. */
export async function searchRepo(repo: string, query: string, limit = 60) {
  const sha = await headSha(repo);
  const out = await git(
    repo,
    ['grep', '-n', '-I', '-F', '-i', '--max-count=20', '-e', query, sha, '--'],
    {
      maxBuffer: 8 * 1024 * 1024,
    },
  ).catch((err: { gitExit?: unknown }) => {
    // git grep exits 1 when nothing matches.
    if (err.gitExit === 1) return '';
    throw gitError(err, 'Could not search the repo');
  });
  const prefix = `${sha}:`;
  const lines = out.split('\n').filter(Boolean);
  const matches = lines.slice(0, limit).map((l) => {
    const rest = l.startsWith(prefix) ? l.slice(prefix.length) : l;
    const m = /^(.*?):(\d+):(.*)$/.exec(rest);
    return m
      ? { path: m[1] ?? '', line: Number(m[2]), text: (m[3] ?? '').trim().slice(0, 240) }
      : { path: rest, line: 0, text: '' };
  });
  return { commit: sha.slice(0, 7), matches, truncated: lines.length > limit };
}

/** Numbered lines of one tracked file at HEAD (at most 400 per call). */
export async function readRepoFile(repo: string, path: string, from = 1, to?: number) {
  const text = await fileAtHead(repo, path);
  const all = text.split('\n');
  const start = Math.max(1, from);
  const end = Math.min(all.length, to ?? start + MAX_LINES - 1, start + MAX_LINES - 1);
  return {
    path,
    totalLines: all.length,
    from: start,
    to: end,
    content: all
      .slice(start - 1, end)
      .map((l, i) => `${start + i}: ${l}`)
      .join('\n'),
  };
}
