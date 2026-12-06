import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Plan } from '@daybreak/contracts';
import { PlanBuilder } from './plan-builder';

export const ISSUE_STEP = 'github.issue.create';

export const IssueStepSchema = z.object({
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  title: z.string().min(3).max(200),
  body: z.string().min(1).max(60_000),
  /** In the body's footer; lets a retry find the issue instead of filing it twice. */
  marker: z.string().regex(/^daybreak-[0-9a-f-]{36}$/),
});
export type IssueStep = z.infer<typeof IssueStepSchema>;

/** Draft GitHub issues as a plan: nothing is filed until the user approves. */
export function buildIssuesPlan(input: {
  appId: string;
  appName: string;
  repo: string;
  issues: { title: string; body: string; reviews: number }[];
}): Plan {
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'github_issues',
    title: `File ${input.issues.length} GitHub issue${input.issues.length === 1 ? '' : 's'} for ${input.appName}`,
    goal: `Track bugs people reported in reviews, in ${input.repo}`,
  });
  for (const issue of input.issues) {
    const marker = `daybreak-${randomUUID()}`;
    plan.add({
      kind: ISSUE_STEP,
      input: IssueStepSchema.parse({
        repo: input.repo,
        title: issue.title,
        body: `${issue.body}\n\n<sub>Filed from app reviews by Daybreak · ${marker}</sub>`,
        marker,
      }),
      title: `Open “${issue.title}”`,
      detail: `In ${input.repo} · from ${issue.reviews} review${issue.reviews === 1 ? '' : 's'}`,
      change: 'create',
      group: input.repo,
    });
  }
  return plan.finalize();
}
