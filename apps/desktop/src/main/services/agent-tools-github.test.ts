import { expect, it, vi } from 'vitest';
import type { App, Plan, Review } from '@daybreak/contracts';
import { buildGithubTools } from './agent-tools-github';

const APP = '00000000-0000-4000-8000-000000000001';
const review = (id: string, appId = APP): Review => ({
  id,
  appId,
  store: 'app_store',
  storeReviewId: id,
  rating: 1,
  title: 'Lost my notes',
  body: '@devteam sync lost everything, fixes #4?',
  locale: 'en',
  territory: 'USA',
  appVersion: '4.2',
  author: 'kay',
  createdAt: Date.UTC(2026, 11, 3),
  status: 'new',
});

function setup(remote: string | null = 'git@github.com:fernly/app.git') {
  const plans: Plan[] = [];
  const reviewPlan = vi.fn(async () => ({ status: 'draft' }));
  const [tool] = buildGithubTools({
    listApps: async () => [{ id: APP, name: 'Fernly', repoPath: '/code/fernly' } as App],
    createPlan: async (p) => (plans.push(p), p),
    interactions: { reviewPlan } as never,
    worker: async () => [
      review('00000000-0000-4000-8000-0000000000a1'),
      review('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-000000000009'),
    ],
    repoOf: async () => remote,
  });
  if (!tool) throw new Error('missing tool');
  return { tool, plans, reviewPlan };
}

it('drafts an issue plan in the origin repo, quoting only this app’s reviews, defused', async () => {
  const s = setup();
  await s.tool.run(
    s.tool.input.parse({
      appId: APP,
      issues: [
        {
          title: 'iCloud sync drops entries',
          summary: 'Since 4.2, sync loses entries on iOS 18.',
          reviewIds: [
            '00000000-0000-4000-8000-0000000000a1',
            '00000000-0000-4000-8000-0000000000b2',
          ],
        },
      ],
    }),
  );
  const step = s.plans[0]?.steps[0];
  const body = (step?.input as { body: string; repo: string }).body;
  expect(step?.input).toMatchObject({ repo: 'fernly/app', title: 'iCloud sync drops entries' });
  expect(body).toContain('What people wrote (1)');
  expect(body).toContain('★☆☆☆☆ · App Store · v4.2 · USA · 2026-12-03');
  expect(body).not.toMatch(/@devteam|fixes #4/);
  expect(s.reviewPlan).toHaveBeenCalled();
});

it('needs a GitHub origin', async () => {
  const s = setup('git@gitlab.com:fernly/app.git');
  await expect(
    s.tool.run(
      s.tool.input.parse({
        appId: APP,
        issues: [
          {
            title: 'Bug',
            summary: 'Something breaks',
            reviewIds: ['00000000-0000-4000-8000-0000000000a1'],
          },
        ],
      }),
    ),
  ).rejects.toThrow(/no GitHub origin/);
});
