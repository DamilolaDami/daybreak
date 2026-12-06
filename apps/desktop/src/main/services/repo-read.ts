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

/** Whether a path is a tracked file at HEAD. */
export async function isTracked(repo: string, path: string): Promise<boolean> {
  const p = checkPath(path);
  return git(repo, ['cat-file', '-e', `HEAD:${p}`])
    .then(() => true)
    .catch(() => false);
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

const REF = /^(?!-)[\w./-]{1,100}$/;
const MAX_PATCH = 20_000;

async function commitOf(repo: string, ref: string): Promise<string> {
  if (!REF.test(ref)) throw appError('INVALID_INPUT', `“${ref}” isn’t a tag or commit name.`);
  return git(repo, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])
    .then((s) => s.trim())
    .catch(() => {
      throw appError('NOT_FOUND', `${ref} isn’t a tag or commit in this repo.`);
    });
}

/**
 * What changed between two releases: commits, a per-file summary, and a
 * bounded patch for a few named files. Defaults to the highest version tag and the one
 * before it.
 */
export async function releaseDiff(
  repo: string,
  input: { from?: string; to?: string; paths?: string[] },
) {
  let { from, to } = input;
  if (!from || !to) {
    const tags = (await git(repo, ['tag', '--sort=-v:refname']))
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean);
    to ??= tags[0];
    from ??= tags[tags.indexOf(to ?? '') + 1];
    if (!from || !to)
      throw appError(
        'INVALID_INPUT',
        'This repo needs at least two release tags; pass from and to (tags or commits).',
      );
  }
  const [a, b] = await Promise.all([commitOf(repo, from), commitOf(repo, to)]);
  const range = `${a}..${b}`;
  const [log, stat] = await Promise.all([
    git(repo, ['log', '--no-merges', '-n100', '--pretty=format:%h %ad %s', '--date=short', range]),
    git(repo, ['diff', '--stat=200', '--stat-count=200', range]),
  ]);
  const paths = (input.paths ?? []).slice(0, 5).map(checkPath);
  let patch = paths.length ? await git(repo, ['diff', '--unified=3', range, '--', ...paths]) : '';
  const truncated = patch.length > MAX_PATCH;
  if (truncated) patch = patch.slice(0, MAX_PATCH);
  return {
    from,
    to,
    commits: log ? log.split('\n') : [],
    stat: stat.trim(),
    patch,
    patchTruncated: truncated,
  };
}

/** The `origin` remote's URL, or null when there is none. */
export async function originUrl(repo: string): Promise<string | null> {
  return git(repo, ['remote', 'get-url', 'origin'])
    .then((s) => s.trim() || null)
    .catch(() => null);
}

/** The commit HEAD points at, and the branch name if it's on one. */
export async function headCommit(repo: string): Promise<{ sha: string; branch: string | null }> {
  const sha = (await git(repo, ['rev-parse', 'HEAD'])).trim();
  const branch = await git(repo, ['symbolic-ref', '--quiet', '--short', 'HEAD'])
    .then((s) => s.trim() || null)
    .catch(() => null);
  return { sha, branch };
}
