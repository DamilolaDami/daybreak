import { lstat, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { z } from 'zod';
import { applyEdits, CodeEditSchema, RepoPathSchema } from '@daybreak/agent';
import { appError } from '@daybreak/core';

/** The parts of a drafted crash fix that change files. */
export const FixChangesSchema = z.object({
  edits: z.array(CodeEditSchema).max(20).default([]),
  newFiles: z
    .array(z.object({ path: RepoPathSchema, content: z.string().min(1).max(20_000) }))
    .max(5)
    .default([]),
  deleteFiles: z.array(RepoPathSchema).max(5).default([]),
});
export type FixChanges = z.infer<typeof FixChangesSchema>;

/**
 * Apply a drafted fix to the checks worktree (Daybreak's own scratch copy,
 * reset to HEAD before every run), so the user's commands can test it before
 * the agent proposes it. Never follows links or leaves the worktree.
 */
export async function applyFixToWorktree(root: string, raw: unknown): Promise<string[]> {
  const fix = FixChangesSchema.parse(raw);
  const inside = (path: string) => {
    const file = resolve(root, path);
    if (!file.startsWith(root + sep))
      throw appError('INVALID_INPUT', `${path} is outside the repo.`);
    return file;
  };
  const regular = async (path: string) => {
    const st = await lstat(inside(path)).catch(() => null);
    if (!st?.isFile()) throw appError('NOT_FOUND', `${path} isn’t a file in the latest commit.`);
    return inside(path);
  };
  const changed: string[] = [];
  const byFile = new Map<string, { find: string; replace: string }[]>();
  for (const e of fix.edits) byFile.set(e.path, [...(byFile.get(e.path) ?? []), e]);
  for (const [path, edits] of byFile) {
    const file = await regular(path);
    await writeFile(file, applyEdits(path, await readFile(file, 'utf8'), edits));
    changed.push(path);
  }
  for (const f of fix.newFiles) {
    const file = inside(f.path);
    if (await lstat(file).catch(() => null))
      throw appError('INVALID_INPUT', `${f.path} already exists; edit it instead.`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, f.content);
    changed.push(f.path);
  }
  for (const path of fix.deleteFiles) {
    await unlink(await regular(path));
    changed.push(path);
  }
  return changed;
}
