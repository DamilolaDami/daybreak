import { expect, it, vi } from 'vitest';
import { buildIssuesPlan, ISSUE_STEP } from '@daybreak/agent';
import { githubExecutors } from './github-issues';

const plan = buildIssuesPlan({
  appId: '00000000-0000-4000-8000-000000000001',
  appName: 'Fernly',
  repo: 'fernly/app',
  issues: [{ title: 'Sync drops entries', body: 'Since 4.2.', reviews: 3 }],
});
const input = plan.steps[0]?.input as { marker: string; body: string };

it('files an approved issue through gh, sending the body on stdin', async () => {
  const run = vi.fn(async (args: string[]) =>
    args[1] === 'list' ? '[]' : 'https://github.com/fernly/app/issues/7\n',
  );
  const exec = githubExecutors(run)[ISSUE_STEP];
  await expect(exec?.(plan.steps[0]?.input, { idempotencyKey: 'k' })).resolves.toEqual({
    created: true,
    url: 'https://github.com/fernly/app/issues/7',
  });
  expect(run).toHaveBeenLastCalledWith(
    [
      'issue',
      'create',
      '--repo',
      'fernly/app',
      '--title',
      'Sync drops entries',
      '--body-file',
      '-',
    ],
    { input: input.body },
  );
  expect(input.body).toContain(input.marker);
});

it('finds the issue a previous attempt filed instead of filing it twice', async () => {
  const run = vi.fn(async () => '[{"number":7,"url":"https://github.com/fernly/app/issues/7"}]');
  await expect(
    githubExecutors(run)[ISSUE_STEP]?.(plan.steps[0]?.input, { idempotencyKey: 'k' }),
  ).resolves.toMatchObject({ created: false, number: 7 });
  expect(run).toHaveBeenCalledTimes(1);
});
