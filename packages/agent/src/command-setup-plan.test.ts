import { describe, expect, it } from 'vitest';
import { buildChangesPlan, CHANGES_STEP } from './changes-plan';
import { buildCommandSetupPlan, SETUP_STEP } from './command-setup-plan';

const APP = '00000000-0000-4000-8000-000000000001';
const analyze = {
  id: '00000000-0000-4000-8000-0000000000c1',
  appId: APP,
  label: 'Analyze',
  argv: ['flutter', 'analyze'],
  cwd: '',
  timeoutMinutes: 10,
  mode: 'ask' as const,
  env: {},
  updatedAt: 1,
};

describe('command setup plan', () => {
  it('adds, updates and keeps commands, and says when one runs without asking', () => {
    const plan = buildCommandSetupPlan({
      appId: APP,
      appName: 'Fernly',
      existing: { commands: [analyze], testCommand: null, releaseBuilds: {} },
      commands: [
        { ...analyze, mode: 'auto' },
        {
          label: 'Tests',
          argv: ['flutter', 'test'],
          cwd: '',
          timeoutMinutes: 10,
          mode: 'ask',
          env: { FLUTTER_ENV: 'ci' },
        },
      ],
      testCommand: { argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 10 },
      releaseBuilds: {
        google_play: {
          argv: ['flutter', 'build', 'appbundle'],
          cwd: '',
          timeoutMinutes: 45,
          artifact: 'build/app/outputs/bundle/release',
          copyFiles: ['android/key.properties'],
        },
      },
    });
    expect(plan.kind).toBe('command-setup');
    expect(plan.steps.map((s) => [s.kind, s.change])).toEqual([
      [SETUP_STEP.command, 'update'],
      [SETUP_STEP.command, 'create'],
      [SETUP_STEP.testCommand, 'create'],
      [SETUP_STEP.releaseBuild, 'create'],
    ]);
    expect(plan.steps[0]?.detail).toMatch(/^Runs without asking/);
    expect(plan.steps[0]?.input).toMatchObject({ id: analyze.id });
    expect(plan.steps[1]?.detail).toMatch(/sets FLUTTER_ENV/);
  });

  it('shows an identical command as unchanged and refuses an empty proposal', () => {
    const plan = buildCommandSetupPlan({
      appId: APP,
      appName: 'Fernly',
      existing: { commands: [analyze], testCommand: null, releaseBuilds: {} },
      commands: [analyze],
    });
    expect(plan.steps[0]?.change).toBe('unchanged');
    expect(() =>
      buildCommandSetupPlan({
        appId: APP,
        appName: 'Fernly',
        existing: { commands: [], testCommand: null, releaseBuilds: {} },
        commands: [],
      }),
    ).toThrow(/at least one/);
  });
});

describe('changes plan', () => {
  it('commits on a daybreak/ branch named from the agent’s slug', () => {
    const plan = buildChangesPlan({
      appId: APP,
      appName: 'Fernly',
      argv: ['dart', 'format', '.'],
      baseSha: 'a'.repeat(40),
      files: ['lib/a.dart', 'lib/b.dart'],
      patch: 'diff --git a/lib/a.dart b/lib/a.dart',
      branchName: 'Format Code!',
      message: 'style: format',
      reason: 'Keep formatting consistent',
    });
    expect(plan.title).toBe('Commit 2 changed files on daybreak/format-code for Fernly');
    expect(plan.steps[0]?.kind).toBe(CHANGES_STEP);
    expect(plan.steps[0]?.detail).toMatch(/nothing is pushed/);
  });
});
