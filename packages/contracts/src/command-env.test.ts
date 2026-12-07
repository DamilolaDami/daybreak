import { expect, it } from 'vitest';
import { CommandEnvSchema, envLines, parseEnvLines, RunOptionsSchema } from './app-command';

it('accepts ordinary variables and refuses ones that change how programs load', () => {
  expect(CommandEnvSchema.safeParse({ FLUTTER_ENV: 'ci', JAVA_OPTS: '-Xmx2g' }).success).toBe(true);
  for (const bad of [
    'PATH',
    'path',
    'DYLD_INSERT_LIBRARIES',
    'LD_PRELOAD',
    'NODE_OPTIONS',
    'GIT_DIR',
    '1BAD',
    'A-B',
  ])
    expect(CommandEnvSchema.safeParse({ [bad]: 'x' }).success, bad).toBe(false);
  const many = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`V${i}`, 'x']));
  expect(CommandEnvSchema.safeParse(many).success).toBe(false);
});

it('reads NAME=value lines and writes them back', () => {
  const env = parseEnvLines('FLUTTER_ENV=ci\n\n  URL=https://x.test/?a=b  \nEMPTY');
  expect(env).toEqual({ FLUTTER_ENV: 'ci', URL: 'https://x.test/?a=b', EMPTY: '' });
  expect(envLines({ A: '1', B: '2' })).toBe('A=1\nB=2');
});

it('won’t keep changes from a run that includes uncommitted work', () => {
  expect(RunOptionsSchema.safeParse({ withUncommitted: true, keepChanges: true }).success).toBe(
    false,
  );
  expect(RunOptionsSchema.parse({})).toEqual({ withUncommitted: false, keepChanges: false });
});
