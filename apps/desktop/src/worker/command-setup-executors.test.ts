import { expect, it, vi } from 'vitest';
import { SETUP_STEP } from '@daybreak/agent';
import type { AppCommand } from '@daybreak/contracts';
import { commandSetupExecutors } from './command-setup-executors';

const APP = '00000000-0000-4000-8000-000000000001';
const ctx = { idempotencyKey: 'k' } as never;
const existing: AppCommand = {
  id: '00000000-0000-4000-8000-0000000000c1',
  appId: APP,
  label: 'Analyze',
  argv: ['flutter', 'analyze'],
  cwd: '',
  timeoutMinutes: 10,
  mode: 'ask',
  env: {},
  updatedAt: 1,
};

it('saves approved setup into Daybreak’s settings, updating a command already listed', async () => {
  const deps = {
    listCommands: () => [existing],
    saveCommand: vi.fn(
      (_a: string, id: string | null, d: Omit<AppCommand, 'id' | 'appId' | 'updatedAt'>) => ({
        ...existing,
        ...d,
        id: id ?? 'new',
      }),
    ),
    setTestCommand: vi.fn(),
    setReleaseBuild: vi.fn(),
  };
  const ex = commandSetupExecutors(APP, deps);
  await ex[SETUP_STEP.command]?.(
    { id: null, command: { ...existing, mode: 'auto', env: { CI: '1' } } },
    ctx,
  );
  expect(deps.saveCommand).toHaveBeenCalledWith(
    APP,
    existing.id,
    expect.objectContaining({ mode: 'auto', env: { CI: '1' } }),
  );
  await ex[SETUP_STEP.testCommand]?.({ testCommand: { argv: ['flutter', 'test'] } }, ctx);
  expect(deps.setTestCommand).toHaveBeenCalledWith(APP, {
    argv: ['flutter', 'test'],
    cwd: '',
    timeoutMinutes: 10,
  });
  await expect(
    ex[SETUP_STEP.command]?.({ id: null, command: { ...existing, env: { PATH: '/evil' } } }, ctx),
  ).rejects.toThrow();
});

it('refuses when settings can’t be written here', async () => {
  await expect(
    commandSetupExecutors(APP, undefined)[SETUP_STEP.testCommand]?.(
      { testCommand: { argv: ['flutter', 'test'] } },
      ctx,
    ),
  ).rejects.toThrow(/can’t be changed/);
});
