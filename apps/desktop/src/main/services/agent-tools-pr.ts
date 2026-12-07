import { z } from 'zod';
import { buildPullRequestPlan, DaybreakBranchSchema, defineTool } from '@daybreak/agent';
import type { App, Plan } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { githubRepoOf } from '../../shared/gh';
import { git } from '../../shared/git';
import type { AgentInteractions } from './agent-interactions';
import { originUrl } from './repo-read';

export interface PullRequestToolDeps {
  listApps(): Promise<App[]>;
  createPlan(plan: Plan): Promise<Plan>;
  interactions: AgentInteractions;
}

async function daybreakBranches(repo: string) {
  const out = await git(repo, [
    'for-each-ref',
    '--format=%(refname:short)',
    '--sort=-committerdate',
    'refs/heads/daybreak/',
  ]).catch(() => '');
  return out.split('\n').filter(Boolean).slice(0, 10);
}

/** The branch origin's HEAD points at, if git knows it. */
async function defaultBranch(repo: string) {
  const out = await git(repo, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']).catch(
    () => '',
  );
  return out.trim().replace(/^refs\/remotes\/origin\//, '') || null;
}

/**
 * Open a pull request for a branch Daybreak made (a crash fix, or kept
 * changes), as a plan (ADR 0026). Pushing and opening it use the user's own
 * git and GitHub CLI login, only after approval.
 */
export function buildPullRequestTools(deps: PullRequestToolDeps) {
  return [
    defineTool({
      name: 'propose_pull_request',
      title: 'Drafting a pull request',
      description:
        'Draft a plan to push a daybreak/ branch (from a crash fix or kept changes) to the app’s GitHub origin and open a pull request for it. Only daybreak/ branches; never the user’s own. Write a short title and a body that says what changed and why, and how it was checked. base defaults to origin’s default branch. Pushing is never forced; the user approves before anything leaves the machine.',
      readOnly: false,
      input: z.object({
        appId: z.string().describe('Daybreak app id from list_apps'),
        branch: DaybreakBranchSchema.describe('e.g. daybreak/fix-cart-crash-1a2b3c4'),
        title: z.string().trim().min(3).max(120),
        body: z.string().trim().max(10_000),
        base: z
          .string()
          .regex(/^[\w.-]+(\/[\w.-]+)*$/)
          .optional(),
        goal: z.string().max(200).optional(),
      }),
      run: async ({ appId, branch, title, body, base, goal }) => {
        const app = (await deps.listApps()).find((a) => a.id === appId);
        if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
        if (!app.repoPath)
          throw appError('INVALID_INPUT', `${app.name} has no linked code folder.`);
        const origin = await originUrl(app.repoPath);
        const repo = origin ? githubRepoOf(origin) : null;
        if (!repo)
          throw appError('INVALID_INPUT', `${app.name}’s code folder has no GitHub origin.`);
        const headSha = (
          await git(app.repoPath, [
            'rev-parse',
            '--verify',
            '--quiet',
            `refs/heads/${branch}`,
          ]).catch(() => '')
        ).trim();
        if (!headSha) {
          const have = await daybreakBranches(app.repoPath);
          throw appError(
            'NOT_FOUND',
            have.length
              ? `No branch ${branch}. Daybreak branches here: ${have.join(', ')}.`
              : `No branch ${branch}, and no daybreak/ branches in this folder.`,
          );
        }
        const into = base ?? (await defaultBranch(app.repoPath)) ?? 'main';
        const count = await git(app.repoPath, ['rev-list', '--count', `origin/${into}..${headSha}`])
          .then((s) => Number.parseInt(s.trim(), 10))
          .catch(() => Number.NaN);
        if (count === 0)
          throw appError('INVALID_INPUT', `${branch} has no commits that aren’t on ${into}.`);
        const plan = await deps.createPlan(
          buildPullRequestPlan({
            appId,
            appName: app.name,
            step: {
              repo,
              branch,
              base: into,
              headSha,
              title,
              body: `${body}\n\n<sub>Opened by Daybreak</sub>`,
            },
            commits: Number.isNaN(count) ? null : count,
            ...(goal ? { goal } : {}),
          }),
        );
        return deps.interactions.reviewPlan(plan, app.name, `Open a pull request for ${branch}`);
      },
    }),
  ];
}
