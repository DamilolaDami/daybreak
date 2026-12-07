import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { App, Plan } from '@daybreak/contracts';
import { buildPullRequestTools } from './agent-tools-pr';

const APP = '00000000-0000-4000-8000-000000000001';
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function repo(origin = 'git@github.com:fernly/app.git') {
  const r = mkdtempSync(join(tmpdir(), 'daybreak-pr-'));
  dirs.push(r);
  const g = (...a: string[]) => execFileSync('git', ['-C', r, ...a], { encoding: 'utf8' });
  execFileSync('git', ['init', '-q', '-b', 'main', r]);
  g('config', 'user.name', 'T');
  g('config', 'user.email', 't@example.com');
  writeFileSync(join(r, 'a.txt'), 'a');
  g('add', '.');
  g('commit', '-q', '-m', 'init');
  g('branch', 'daybreak/fix-cart-1a2b3c4');
  g('remote', 'add', 'origin', origin);
  return { r, sha: g('rev-parse', 'HEAD').trim() };
}

function setup(path: string) {
  const plans: Plan[] = [];
  const reviewPlan = vi.fn(async () => ({ status: 'draft' }));
  const [tool] = buildPullRequestTools({
    listApps: async () => [{ id: APP, name: 'Fernly', repoPath: path } as App], // only what the tool reads
    createPlan: async (p) => (plans.push(p), p),
    interactions: { reviewPlan } as never,
  });
  if (!tool) throw new Error('missing tool');
  return { tool, plans, reviewPlan };
}

it('drafts a pull request for an existing daybreak/ branch at its current commit', async () => {
  const { r, sha } = repo();
  const s = setup(r);
  await s.tool.run(
    s.tool.input.parse({
      appId: APP,
      branch: 'daybreak/fix-cart-1a2b3c4',
      title: 'Fix the cart crash',
      body: 'Guards items[0].',
    }),
  );
  expect(s.plans[0]?.steps[0]?.input).toMatchObject({
    repo: 'fernly/app',
    branch: 'daybreak/fix-cart-1a2b3c4',
    base: 'main',
    headSha: sha,
  });
  expect(s.reviewPlan).toHaveBeenCalled();
});

it('lists the daybreak/ branches when the one asked for is missing', async () => {
  const s = setup(repo().r);
  await expect(
    s.tool.run(
      s.tool.input.parse({ appId: APP, branch: 'daybreak/nope', title: 'Fix it', body: '' }),
    ),
  ).rejects.toThrow(/Daybreak branches here: daybreak\/fix-cart-1a2b3c4/);
});

it('never takes a branch outside daybreak/', () => {
  const s = setup('/x');
  expect(() =>
    s.tool.input.parse({ appId: APP, branch: 'main', title: 'Fix it', body: '' }),
  ).toThrow();
});

it('needs a GitHub origin', async () => {
  const s = setup(repo('git@gitlab.com:fernly/app.git').r);
  await expect(
    s.tool.run(
      s.tool.input.parse({
        appId: APP,
        branch: 'daybreak/fix-cart-1a2b3c4',
        title: 'Fix it',
        body: '',
      }),
    ),
  ).rejects.toThrow(/no GitHub origin/);
});
