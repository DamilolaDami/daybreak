import { expect, it } from 'vitest';
import { githubRepoOf, quietMarkdown } from './gh';

it('reads owner/name from GitHub remotes only', () => {
  expect(githubRepoOf('git@github.com:fernly/app.git')).toBe('fernly/app');
  expect(githubRepoOf('https://github.com/fernly/app')).toBe('fernly/app');
  expect(githubRepoOf('https://x-token@github.com/fernly/app.git\n')).toBe('fernly/app');
  expect(githubRepoOf('ssh://git@github.com/fernly/my.app.git')).toBe('fernly/my.app');
  expect(githubRepoOf('git@gitlab.com:fernly/app.git')).toBeNull();
  expect(githubRepoOf('https://github.com.evil.io/fernly/app')).toBeNull();
});

it('defuses mentions, issue links and closing keywords in review text', () => {
  const out = quietMarkdown('@dev please fix #12, this closes #3');
  expect(out).not.toMatch(/@dev|[^\u200b]#12|closes #3/);
  expect(out.replace(/\u200b/g, '')).toBe('@dev please fix #12, this closes #3');
});
