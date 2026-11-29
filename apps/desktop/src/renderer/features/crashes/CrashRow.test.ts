import { expect, it } from 'vitest';
import { shortRelease } from './CrashRow';

it('shortens Sentry release ids to the version and build', () => {
  expect(shortRelease('com.eats.eatwise@1.9.6+1')).toBe('1.9.6 (1)');
  expect(shortRelease('frontend@2.0.0')).toBe('2.0.0');
  expect(shortRelease('1.4')).toBe('1.4');
});
