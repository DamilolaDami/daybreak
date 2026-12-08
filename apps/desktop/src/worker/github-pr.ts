import { z } from 'zod';
import { PR_STEP, PrStepSchema, type StepExecutor } from '@daybreak/agent';
import { appError } from '@daybreak/core';
import { gh, githubRepoOf } from '../shared/gh';
import { git } from '../shared/git';

const Found = z.array(z.object({ number: z.number(), url: z.string(), state: z.string() }));

/**
 * Push an approved daybreak/ branch and open its pull request (ADR 0026).
 * An "ensure": a pull request already open for the branch is returned, not
 * opened twice. The push is a plain fast-forward to the same branch name on
 * origin; it fails rather than overwrite anything there.
 */
export function pullRequestExecutors(
  repoPath: string | null,
  run: { gh: typeof gh; git: typeof git } = { gh, git },
): Record<string, StepExecutor> {
  return {
    [PR_STEP]: async (raw) => {
      const step = PrStepSchema.parse(raw);
      if (!repoPath)
        throw appError(
          'NOT_FOUND',
          'This app has no linked code folder. Link one from the app’s ⋯ menu → Link code folder.',
        );
      const ref = `refs/heads/${step.branch}`;
      const sha = (
        await run.git(repoPath, ['rev-parse', '--verify', '--quiet', ref]).catch(() => '')
      ).trim();
      if (!sha) throw appError('NOT_FOUND', `${step.branch} isn’t in the code folder any more.`);
      if (sha !== step.headSha)
        throw appError(
          'INVALID_INPUT',
          `${step.branch} has new commits since this plan was drafted. Draft the pull request again.`,
        );
      const origin = (
        await run.git(repoPath, ['remote', 'get-url', 'origin']).catch(() => '')
      ).trim();
      if (githubRepoOf(origin) !== step.repo)
        throw appError('INVALID_INPUT', `origin no longer points at ${step.repo}.`);

      const open = Found.parse(
        JSON.parse(
          (await run.gh([
            'pr',
            'list',
            '--repo',
            step.repo,
            '--head',
            step.branch,
            '--state',
            'open',
            '--json',
            'number,url,state',
          ])) || '[]',
        ),
      )[0];

      try {
        await run.git(repoPath, ['push', '--no-verify', 'origin', `${ref}:${ref}`], {
          network: true,
          timeout: 120_000,
        });
      } catch (err) {
        throw appError(
          'PROVIDER_ERROR',
          `git couldn’t push ${step.branch}${err instanceof Error && err.message ? ` (${err.message.slice(0, 200)})` : ''}. If origin has other commits on it, pull them in first.`,
        );
      }
      if (open) return { created: false, pushed: true, number: open.number, url: open.url };

      const out = await run.gh(
        [
          'pr',
          'create',
          '--repo',
          step.repo,
          '--head',
          step.branch,
          '--base',
          step.base,
          '--title',
          step.title,
          '--body-file',
          '-',
        ],
        { input: step.body },
      );
      return { created: true, pushed: true, url: out.trim().split('\n').at(-1) ?? out.trim() };
    },
  };
}
