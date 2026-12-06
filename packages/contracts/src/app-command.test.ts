import { expect, it } from 'vitest';
import { commandStatus, sameCommand } from './app-command';
import { contract } from './ipc';

it('round-trips the command channels and rejects unsafe input', () => {
  const save = contract['apps.saveCommand'].input;
  const ok = {
    appId: '00000000-0000-4000-8000-000000000001',
    id: null,
    command: {
      label: ' Analyze ',
      argv: ['flutter', 'analyze'],
      cwd: 'app',
      timeoutMinutes: 5,
      mode: 'auto',
    },
  };
  expect(save.parse(ok).command.label).toBe('Analyze');
  expect(save.safeParse({ ...ok, command: { ...ok.command, cwd: '/etc' } }).success).toBe(false);
  expect(save.safeParse({ ...ok, command: { ...ok.command, mode: 'always' } }).success).toBe(false);
  expect(save.safeParse({ ...ok, command: { ...ok.command, timeoutMinutes: 90 } }).success).toBe(
    false,
  );
  expect(contract['commands.stop'].input.parse({ runId: 'abc' })).toEqual({ runId: 'abc' });
});

it('matches commands on argv and folder, and reads a run’s status', () => {
  const a = { argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 5 };
  expect(sameCommand(a, { ...a, timeoutMinutes: 20 })).toBe(true);
  expect(sameCommand(a, { ...a, cwd: 'app' })).toBe(false);
  expect(sameCommand(a, { ...a, argv: ['flutter', 'test', '--update-goldens'] })).toBe(false);
  const r = { exitCode: 0, timedOut: false, stopped: false, durationMs: 1, tail: '' };
  expect(commandStatus(r)).toBe('passed');
  expect(commandStatus({ ...r, exitCode: 1 })).toBe('failed');
  expect(commandStatus({ ...r, stopped: true })).toBe('stopped');
});
