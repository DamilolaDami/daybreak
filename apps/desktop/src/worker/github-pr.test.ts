import { describe, expect, it, vi } from 'vitest';
import { PR_STEP } from '@daybreak/agent';
import type { gh as Gh } from '../shared/gh';
import type { git as Git } from '../shared/git';
import { pullRequestExecutors } from './github-pr';

const SHA = 'd'.repeat(40);
const step = {
  repo: 'fernly/app',
  branch: 'daybreak/fix-cart-crash-1a2b3c4',
  base: 'main',
  headSha: SHA,
  title: 'Fix the cart crash',
  body: 'Guards items[0].',
};
const ctx = { idempotencyKey: 'k' };

function setup(opts: { sha?: string; open?: unknown[]; pushFails?: boolean } = {}) {
  const git = vi.fn<typeof Git>(async (_cwd, args) => {
    if (args[0] === 'rev-parse') return `${opts.sha ?? SHA}\n`;
    if (args[0] === 'remote') return 'git@github.com:fernly/app.git\n';
    if (args[0] === 'push') {
      if (opts.pushFails) throw new Error('! [rejected] (fetch first)');
      return '';
    }
    throw new Error(`unexpected git ${args.join(' ')}`);
  });
  const gh = vi.fn<typeof Gh>(async (args) => {
    if (args[1] === 'list') return JSON.stringify(opts.open ?? []);
    if (args[1] === 'create') return 'https://github.com/fernly/app/pull/7\n';
    throw new Error(`unexpected gh ${args.join(' ')}`);
  });
  return { git, gh, run: pullRequestExecutors('/code/fernly', { git, gh })[PR_STEP] };
}

describe('open pull request', () => {
  it('pushes the branch without force, then opens the pull request', async () => {
    const s = setup();
    await expect(s.run?.(step, ctx)).resolves.toEqual({
      created: true,
      pushed: true,
      url: 'https://github.com/fernly/app/pull/7',
    });
    const push = s.git.mock.calls.find((c) => c[1][0] === 'push');
    expect(push?.[1]).toEqual([
      'push',
      '--no-verify',
      'origin',
      `refs/heads/${step.branch}:refs/heads/${step.branch}`,
    ]);
    expect(push?.[1].join(' ')).not.toMatch(/force|\+refs/);
    expect(s.gh.mock.calls.at(-1)?.[1]).toEqual({ input: step.body });
  });

  it('returns the pull request that is already open', async () => {
    const s = setup({
      open: [{ number: 7, url: 'https://github.com/fernly/app/pull/7', state: 'OPEN' }],
    });
    await expect(s.run?.(step, ctx)).resolves.toMatchObject({ created: false, number: 7 });
    expect(s.gh.mock.calls.some((c) => c[0][1] === 'create')).toBe(false);
  });

  it('refuses when the branch moved since approval', async () => {
    const s = setup({ sha: 'e'.repeat(40) });
    await expect(s.run?.(step, ctx)).rejects.toThrow(/new commits since this plan/);
    expect(s.git.mock.calls.some((c) => c[1][0] === 'push')).toBe(false);
  });

  it('explains a rejected push', async () => {
    const s = setup({ pushFails: true });
    await expect(s.run?.(step, ctx)).rejects.toThrow(/couldn’t push .*rejected/);
    expect(s.gh.mock.calls.some((c) => c[0][1] === 'create')).toBe(false);
  });
});
