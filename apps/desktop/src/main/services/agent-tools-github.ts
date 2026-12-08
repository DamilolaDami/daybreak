import { z } from 'zod';
import { buildIssuesPlan, defineTool } from '@daybreak/agent';
import { ReviewSchema, type App, type Plan, type Review } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { githubRepoOf, quietMarkdown } from '../../shared/gh';
import type { InternalChannel, WorkerChannel } from '../../shared/worker-protocol';
import type { AgentInteractions } from './agent-interactions';
import { originUrl } from './repo-read';

export interface GithubToolDeps {
  listApps(): Promise<App[]>;
  createPlan(plan: Plan): Promise<Plan>;
  interactions: AgentInteractions;
  worker(channel: WorkerChannel | InternalChannel, input: unknown): Promise<unknown>;
  /** The GitHub repo for a code folder ("owner/name"), from its origin remote. */
  repoOf?(path: string): Promise<string | null>;
}

const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** One quoted review, with mentions and issue links defused. */
function quote(r: Review) {
  const meta = [
    stars(r.rating),
    r.store === 'app_store' ? 'App Store' : 'Google Play',
    r.appVersion ? `v${r.appVersion}` : null,
    r.territory,
    day(r.createdAt),
  ]
    .filter(Boolean)
    .join(' · ');
  const text = quietMarkdown(`${r.title ? `**${r.title}** ` : ''}${r.body}`.slice(0, 1200));
  return `> ${meta}\n>\n${text
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n')}`;
}

/**
 * Group bug reports from reviews into GitHub issues, as a plan. The issues
 * are filed with the user's own `gh` login only after they approve it.
 */
export function buildGithubTools(deps: GithubToolDeps) {
  return [
    defineTool({
      name: 'propose_github_issues',
      title: 'Drafting GitHub issues',
      description:
        'Draft GitHub issues for bugs people report in reviews: one issue per distinct problem, each citing the reviews it comes from (find them with search_reviews). The repo is the app’s linked code folder’s GitHub origin. Write a short, neutral title and a summary of the symptoms, affected versions and devices; Daybreak quotes the reviews under it with mentions defused. The user reviews the plan; issues are filed with their own GitHub CLI login only after they approve. Never include reviewers’ personal details beyond what the review shows.',
      readOnly: false,
      input: z.object({
        appId: z.string().describe('Daybreak app id from list_apps'),
        issues: z
          .array(
            z.object({
              title: z.string().trim().min(3).max(120),
              summary: z
                .string()
                .trim()
                .min(10)
                .max(4000)
                .describe('Markdown: what breaks, where, since when'),
              reviewIds: z.array(z.string().uuid()).min(1).max(20),
            }),
          )
          .min(1)
          .max(10),
      }),
      run: async ({ appId, issues }) => {
        const app = (await deps.listApps()).find((a) => a.id === appId);
        if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
        if (!app.repoPath)
          throw appError(
            'INVALID_INPUT',
            `${app.name} has no linked code folder, so there’s no GitHub repo to file in. Link one from the app’s ⋯ menu → Link code folder.`,
          );
        const url = await (deps.repoOf ?? originUrl)(app.repoPath);
        const repo = url ? githubRepoOf(url) : null;
        if (!repo)
          throw appError('INVALID_INPUT', `${app.name}’s code folder has no GitHub origin remote.`);
        const ids = [...new Set(issues.flatMap((i) => i.reviewIds))];
        const reviews = z
          .array(ReviewSchema)
          .parse(await deps.worker('reviews.byIds', { ids }))
          .filter((r) => r.appId === appId);
        const plan = await deps.createPlan(
          buildIssuesPlan({
            appId,
            appName: app.name,
            repo,
            issues: issues.map((i) => {
              const cited = reviews.filter((r) => i.reviewIds.includes(r.id));
              if (!cited.length)
                throw appError(
                  'NOT_FOUND',
                  `None of the reviews for “${i.title}” belong to ${app.name}. Use ids from search_reviews.`,
                );
              return {
                title: i.title,
                body: `${quietMarkdown(i.summary)}\n\n### What people wrote (${cited.length})\n\n${cited.map(quote).join('\n\n')}`,
                reviews: cited.length,
              };
            }),
          }),
        );
        return deps.interactions.reviewPlan(
          plan,
          app.name,
          `${issues.length} issue${issues.length === 1 ? '' : 's'} for ${repo}, ready to review`,
        );
      },
    }),
  ];
}
