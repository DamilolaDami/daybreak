import { z } from 'zod';
import { joinCommand, type Plan } from '@daybreak/contracts';
import { PlanBuilder } from './plan-builder';

/**
 * What a command changed (a formatter, a code generator), committed on a new
 * branch in Daybreak's own worktree after approval (ADR 0025). Same rules as
 * a crash fix: never the user's checkout, never pushed.
 */
export const CHANGES_STEP = 'repo.changes.commit';
export const ChangesBranchSchema = z
  .string()
  .regex(/^daybreak\/[a-z0-9][a-z0-9-]{0,48}$/, 'A branch like daybreak/format-code');
export const ChangesStepSchema = z.object({
  branch: ChangesBranchSchema,
  baseSha: z.string().regex(/^[0-9a-f]{40}([0-9a-f]{24})?$/),
  message: z.string().trim().min(1).max(500),
  files: z.array(z.string().min(1).max(500)).min(1).max(1000),
  patch: z.string().min(1),
});
export type ChangesStep = z.infer<typeof ChangesStepSchema>;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'changes';

export function buildChangesPlan(input: {
  appId: string;
  appName: string;
  argv: string[];
  baseSha: string;
  files: string[];
  patch: string;
  /** Short name for the branch, e.g. "format-code"; prefixed with daybreak/. */
  branchName: string;
  message: string;
  reason: string;
}): Plan {
  const branch = ChangesBranchSchema.parse(`daybreak/${slug(input.branchName)}`);
  const step = ChangesStepSchema.parse({
    branch,
    baseSha: input.baseSha,
    message: input.message,
    files: input.files,
    patch: input.patch,
  });
  const n = step.files.length;
  const shown = step.files.slice(0, 8).join(', ');
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'repo-changes',
    title: `Commit ${n} changed file${n === 1 ? '' : 's'} on ${branch} for ${input.appName}`,
    goal: input.reason.trim() || `Keep what ${joinCommand(input.argv)} changed`,
  });
  plan.add({
    kind: CHANGES_STEP,
    input: step,
    change: 'create',
    group: 'Branch',
    title: `Commit what ${joinCommand(input.argv)} changed on a new branch`,
    detail: `${shown}${n > 8 ? ` and ${n - 8} more` : ''} · from commit ${step.baseSha.slice(0, 7)} · your checkout isn’t touched and nothing is pushed`,
  });
  return plan.finalize();
}
