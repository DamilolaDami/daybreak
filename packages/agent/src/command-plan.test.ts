import { expect, it } from 'vitest';
import { COMMAND_STEP } from '@daybreak/contracts';
import { buildCommandPlan } from './command-plan';

it('drafts one non-destructive step that shows the exact command and folder', () => {
  const plan = buildCommandPlan({
    appId: '00000000-0000-4000-8000-000000000001',
    appName: 'Fernly',
    command: {
      argv: ['bundle', 'exec', 'fastlane', 'ios', 'beta'],
      cwd: 'ios',
      timeoutMinutes: 30,
    },
    reason: 'Upload the fixed build to TestFlight',
  });
  expect(plan).toMatchObject({
    kind: 'command',
    status: 'draft',
    goal: 'Upload the fixed build to TestFlight',
  });
  expect(plan.steps).toHaveLength(1);
  expect(plan.steps[0]).toMatchObject({
    kind: COMMAND_STEP,
    destructive: false,
    status: 'pending',
    title: 'Run bundle exec fastlane ios beta',
    input: { argv: ['bundle', 'exec', 'fastlane', 'ios', 'beta'], cwd: 'ios', timeoutMinutes: 30 },
  });
  expect(plan.steps[0]?.detail).toContain('In ios');
});

it('refuses a folder outside the repo', () => {
  expect(() =>
    buildCommandPlan({
      appId: '00000000-0000-4000-8000-000000000001',
      appName: 'Fernly',
      command: { argv: ['ls'], cwd: '../..', timeoutMinutes: 5 },
      reason: 'x',
    }),
  ).toThrow();
});
