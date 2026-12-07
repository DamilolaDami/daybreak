import { describe, expect, it } from 'vitest';
import { buildPullRequestPlan, DaybreakBranchSchema, PR_STEP } from './pr-plan';

const step = {
  repo: 'fernly/app',
  branch: 'daybreak/fix-cart-crash-1a2b3c4',
  base: 'main',
  headSha: 'd'.repeat(40),
  title: 'Fix the cart crash on empty carts',
  body: 'Guards `items[0]`.',
};

describe('buildPullRequestPlan', () => {
  it('is one step that names the branch, base and commit', () => {
    const plan = buildPullRequestPlan({ appId: 'app', appName: 'Fernly', step, commits: 2 });
    expect(plan).toMatchObject({
      kind: 'github_pr',
      title: 'Open a pull request: “Fix the cart crash on empty carts”',
    });
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0]).toMatchObject({ kind: PR_STEP, input: step, change: 'create' });
    expect(plan.steps[0]?.detail).toContain(
      `${step.branch} → main in fernly/app · 2 commits · at ddddddd`,
    );
  });

  it('only takes daybreak/ branches', () => {
    expect(DaybreakBranchSchema.safeParse('main').success).toBe(false);
    expect(DaybreakBranchSchema.safeParse('daybreak/../main').success).toBe(false);
    expect(DaybreakBranchSchema.safeParse('daybreak/changes-2026-12-07').success).toBe(true);
    expect(() =>
      buildPullRequestPlan({
        appId: 'a',
        appName: 'F',
        step: { ...step, branch: 'feature/x' },
        commits: 1,
      }),
    ).toThrow();
  });
});
