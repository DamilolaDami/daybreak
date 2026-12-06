import { z } from 'zod';
import { IssueStepSchema, ISSUE_STEP, type StepExecutor } from '@daybreak/agent';
import { gh } from '../shared/gh';

const Found = z.array(z.object({ number: z.number(), url: z.string() }));

/**
 * Files an approved issue with the user's own GitHub CLI login. An "ensure":
 * the hidden marker in the body finds an issue a previous attempt created.
 */
export function githubExecutors(run: typeof gh = gh): Record<string, StepExecutor> {
  return {
    [ISSUE_STEP]: async (raw) => {
      const step = IssueStepSchema.parse(raw);
      const found = Found.parse(
        JSON.parse(
          (await run([
            'issue',
            'list',
            '--repo',
            step.repo,
            '--state',
            'all',
            '--search',
            `${step.marker} in:body`,
            '--json',
            'number,url',
          ])) || '[]',
        ),
      )[0];
      if (found) return { created: false, number: found.number, url: found.url };
      const url = (
        await run(
          ['issue', 'create', '--repo', step.repo, '--title', step.title, '--body-file', '-'],
          { input: step.body },
        )
      ).trim();
      return { created: true, url: url.split('\n').at(-1) ?? url };
    },
  };
}
