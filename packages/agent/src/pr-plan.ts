import { z } from 'zod';
import type { Plan } from '@daybreak/contracts';
import { PlanBuilder } from './plan-builder';

export const PR_STEP = 'github.pr.open';

/** Only branches Daybreak made (fixes, kept changes) can be pushed. */
export const DaybreakBranchSchema = z
  .string()
  .regex(/^daybreak\/[\w.-]+(\/[\w.-]+)*$/, 'Only daybreak/ branches can be pushed.')
  .refine((b) => !b.includes('..') && !b.endsWith('.lock'), 'Not a valid branch name.');

export const PrStepSchema = z.object({
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  branch: DaybreakBranchSchema,
  base: z.string().regex(/^[\w.-]+(\/[\w.-]+)*$/),
  /** The commit approved; the push refuses if the branch moved since. */
  headSha: z.string().regex(/^[0-9a-f]{40}$/),
  title: z.string().trim().min(3).max(200),
  body: z.string().max(60_000),
});
export type PrStep = z.infer<typeof PrStepSchema>;

/**
 * Push a daybreak/ branch and open a pull request for it, as a plan: the
 * user's own git pushes it (never forced) and their GitHub CLI login opens
 * the pull request, only after they approve.
 */
export function buildPullRequestPlan(input: {
  appId: string;
  appName: string;
  step: PrStep;
  commits: number | null;
  goal?: string;
}): Plan {
  const s = PrStepSchema.parse(input.step);
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'github_pr',
    title: `Open a pull request for ${s.branch}`,
    goal: input.goal ?? `Get ${s.branch} reviewed in ${s.repo}`,
  });
  const n = input.commits;
  plan.add({
    kind: PR_STEP,
    input: s,
    title: `Push ${s.branch} and open “${s.title}”`,
    detail: `Into ${s.base} in ${s.repo}${n !== null ? ` · ${n} commit${n === 1 ? '' : 's'}` : ''} · at ${s.headSha.slice(0, 7)} · with your own git and GitHub CLI login, never forced`,
    change: 'create',
    group: s.repo,
  });
  return plan.finalize();
}
