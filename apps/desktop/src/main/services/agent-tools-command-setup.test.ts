import { describe, expect, it, vi } from 'vitest';
import { CHANGES_STEP, SETUP_STEP } from '@daybreak/agent';
import type { App, AppEvent, Plan } from '@daybreak/contracts';
import { makeAgentInteractions } from './agent-interactions';
import { buildCommandSetupTools } from './agent-tools-command-setup';
import { buildCommandTools } from './agent-tools-commands';

const APP = '00000000-0000-4000-8000-000000000001';
const app = { id: APP, name: 'Fernly', repoPath: '/code/fernly' } as App;
const changes = {
  argv: ['dart', 'format', '.'],
  baseSha: 'b'.repeat(40),
  files: ['lib/a.dart'],
  patch: 'diff --git a/lib/a.dart b/lib/a.dart\n',
};

function setup() {
  const events: AppEvent[] = [];
  const plans = new Map<string, Plan>();
  const interactions = makeAgentInteractions({
    broadcast: (e) => events.push(e),
    getPlan: async (id) => plans.get(id) ?? null,
  });
  const reviewed: Plan[] = [];
  vi.spyOn(interactions, 'reviewPlan').mockImplementation(async (plan) => {
    reviewed.push(plan);
    return { status: 'shown' } as never;
  });
  const worker = vi.fn(async (channel: string, input: unknown): Promise<unknown> => {
    if (channel === 'commands.listed')
      return [
        {
          id: '00000000-0000-4000-8000-0000000000c1',
          appId: APP,
          label: 'Format',
          argv: ['dart', 'format', '.'],
          cwd: '',
          timeoutMinutes: 10,
          mode: 'auto',
          env: {},
          updatedAt: 1,
        },
      ];
    if (channel === 'commands.runListed')
      return {
        exitCode: 0,
        timedOut: false,
        stopped: false,
        durationMs: 10,
        tail: 'ok',
        changedFiles: ['lib/a.dart'],
      };
    if (channel === 'apps.testCommand') return { testCommand: null };
    if (channel === 'apps.releaseBuilds')
      return { builds: { app_store: null, google_play: null }, suggestions: [] };
    if (channel === 'commands.changes')
      return (input as { runId: string }).runId === 'kept' ? changes : null;
    throw new Error(`unexpected ${channel}`);
  });
  const deps = {
    listApps: async () => [app],
    createPlan: async (p: Plan) => {
      plans.set(p.id, p);
      return p;
    },
    broadcast: (e: AppEvent) => events.push(e),
    interactions,
    worker,
  };
  const tools = [...buildCommandTools(deps), ...buildCommandSetupTools(deps)];
  const tool = (name: string) => {
    const t = tools.find((x) => x.name === name);
    if (!t) throw new Error(`missing ${name}`);
    return async (args: Record<string, unknown>) => t.run(t.input.parse({ appId: APP, ...args }));
  };
  return { interactions, worker, reviewed, tool };
}

describe('command setup tools', () => {
  it('proposes commands, tests and a build as one plan and saves nothing itself', async () => {
    const s = setup();
    await s.tool('propose_command_setup')({
      commands: [
        { label: 'Format', command: 'dart format .', mode: 'auto' },
        { label: 'Tests', command: 'flutter test', mode: 'ask', env: { FLUTTER_ENV: 'ci' } },
      ],
      testCommand: { command: 'flutter test' },
      builds: [
        {
          store: 'google_play',
          command: 'flutter build appbundle',
          artifact: 'build/app/outputs/bundle/release',
        },
      ],
    });
    const plan = s.reviewed[0];
    expect(plan?.steps.map((x) => [x.kind, x.change])).toEqual([
      [SETUP_STEP.command, 'unchanged'],
      [SETUP_STEP.command, 'create'],
      [SETUP_STEP.testCommand, 'create'],
      [SETUP_STEP.releaseBuild, 'create'],
    ]);
    expect(s.worker).not.toHaveBeenCalledWith('apps.saveCommand', expect.anything());
  });

  it('refuses a variable that would change how programs load', async () => {
    const s = setup();
    await expect(
      s.tool('propose_command_setup')({
        commands: [
          { label: 'X', command: 'make', mode: 'ask', env: { DYLD_INSERT_LIBRARIES: 'x' } },
        ],
      }),
    ).rejects.toThrow();
  });

  it('keeps a run’s changes, then proposes exactly those as a branch', async () => {
    const s = setup();
    s.interactions.begin('turn-1');
    const r = (await s.tool('run_command')({
      command: 'dart format .',
      reason: 'Format the code',
      keepChanges: true,
    })) as Record<string, unknown>;
    expect(s.worker).toHaveBeenCalledWith(
      'commands.runListed',
      expect.objectContaining({ options: { withUncommitted: false, keepChanges: true } }),
    );
    expect(r).toMatchObject({ changedFiles: ['lib/a.dart'] });
    expect(r.next).toMatch(/propose_command_changes/);

    await s.tool('propose_command_changes')({
      runId: 'kept',
      branchName: 'format-code',
      message: 'style: format',
      reason: 'Consistent formatting',
    });
    const step = s.reviewed[0]?.steps[0];
    expect(step?.kind).toBe(CHANGES_STEP);
    expect(step?.input).toMatchObject({ branch: 'daybreak/format-code', patch: changes.patch });
    await expect(
      s.tool('propose_command_changes')({
        runId: 'gone',
        branchName: 'x',
        message: 'x',
        reason: 'x',
      }),
    ).rejects.toThrow(/no changes kept/);
  });
});
