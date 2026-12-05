import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Plan } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';

/** Step kinds the worker applies to a repo. Each runs in Daybreak's own worktree. */
export const FIX_STEP = {
  worktree: 'repo.worktree.create',
  edit: 'repo.file.edit',
  commit: 'repo.commit',
} as const;

/** A repo-relative path to a tracked file; never absolute, never outside the repo or in .git. */
export const RepoPathSchema = z
  .string()
  .min(1)
  .max(400)
  .refine(
    (p) =>
      !p.startsWith('/') &&
      !p.includes('\\') &&
      !p.includes('\0') &&
      p.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..') &&
      p.split('/')[0] !== '.git',
    'Use a path relative to the repo root, like lib/main.dart',
  );

export const CodeEditSchema = z.object({
  path: RepoPathSchema,
  find: z.string().min(1).max(20_000).describe('Exact text in the file, appearing once'),
  replace: z.string().max(20_000).describe('Replacement text'),
});
export type CodeEdit = z.infer<typeof CodeEditSchema>;

export const CrashFixSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3)
    .max(72)
    .describe('Commit subject, e.g. "Fix crash when cart is empty"'),
  explanation: z
    .string()
    .trim()
    .min(10)
    .max(2000)
    .describe('Why the crash happens and why this change fixes it; goes in the commit body'),
  edits: z.array(CodeEditSchema).min(1).max(20),
});
export type CrashFix = z.infer<typeof CrashFixSchema>;

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

/** Apply exact find/replace edits in order. Each `find` must occur exactly once. */
export function applyEdits(
  path: string,
  content: string,
  edits: { find: string; replace: string }[],
) {
  let out = content;
  for (const e of edits) {
    const at = out.indexOf(e.find);
    if (at === -1)
      throw appError(
        'INVALID_INPUT',
        `${path}: the text to replace isn’t in the file. Read it again.`,
      );
    if (out.indexOf(e.find, at + 1) !== -1)
      throw appError(
        'INVALID_INPUT',
        `${path}: the text to replace appears more than once. Include more surrounding lines.`,
      );
    out = out.slice(0, at) + e.replace + out.slice(at + e.find.length);
  }
  return out;
}

const slug = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '') || 'crash';

/** Lines prefixed with − and +, for the review screen. */
function editText(edits: { find: string; replace: string }[]): string {
  const text = edits
    .map((e) =>
      [
        ...e.find.split('\n').map((l) => `− ${l}`),
        ...(e.replace ? e.replace.split('\n').map((l) => `+ ${l}`) : []),
      ].join('\n'),
    )
    .join('\n⋯\n');
  return text.length > 6000 ? `${text.slice(0, 6000)}\n⋯ (shortened)` : text;
}

/**
 * Turn a proposed fix into a plan: a new branch in Daybreak's own worktree,
 * one step per changed file and a commit. Files are the versions at
 * `baseSha`, read by the caller. Nothing here touches the repo.
 */
export function buildCrashFixPlan(input: {
  appId: string;
  appName: string;
  baseSha: string;
  /** File text at `baseSha`, by repo-relative path. */
  files: Record<string, string>;
  fix: CrashFix;
  crash?: { id: string; title: string } | undefined;
  now?: number;
}): Plan {
  const { fix, baseSha } = input;
  const branch = `daybreak/fix-${slug(fix.title)}-${baseSha.slice(0, 7)}`;
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'crash-fix',
    title: `${fix.title} (${input.appName})`,
    goal: input.crash ? `Fix crash: ${input.crash.title}` : fix.title,
    ...(input.now !== undefined ? { now: input.now } : {}),
  });

  plan.add({
    kind: FIX_STEP.worktree,
    input: { branch, baseSha },
    group: `Branch · ${branch}`,
    title: `Create branch ${branch} from ${baseSha.slice(0, 7)}`,
    detail:
      'In a separate worktree folder that Daybreak manages. Your checkout, current branch and uncommitted work stay as they are.',
  });

  const byFile = new Map<string, CodeEdit[]>();
  for (const e of fix.edits) byFile.set(e.path, [...(byFile.get(e.path) ?? []), e]);
  for (const [path, edits] of byFile) {
    const before = input.files[path];
    if (before === undefined)
      throw appError('INVALID_INPUT', `${path} isn’t a tracked file in the last commit.`);
    const after = applyEdits(path, before, edits);
    if (after === before) throw appError('INVALID_INPUT', `${path}: the edits change nothing.`);
    plan.add({
      kind: FIX_STEP.edit,
      input: {
        branch,
        path,
        beforeHash: sha256(before),
        afterHash: sha256(after),
        edits: edits.map(({ find, replace }) => ({ find, replace })),
      },
      group: `Branch · ${branch}`,
      title: `Edit ${path}`,
      detail: editText(edits),
    });
  }

  const message = `${fix.title}\n\n${fix.explanation}${input.crash ? `\n\nCrash: ${input.crash.title}` : ''}\n\nDrafted by Daybreak.`;
  plan.add({
    kind: FIX_STEP.commit,
    input: { branch, baseSha, message, paths: [...byFile.keys()] },
    group: `Branch · ${branch}`,
    title: `Commit “${fix.title}”`,
    detail:
      'Commits only these files on the new branch. Nothing is pushed; you review, test and push it yourself.',
  });
  return plan.finalize();
}
