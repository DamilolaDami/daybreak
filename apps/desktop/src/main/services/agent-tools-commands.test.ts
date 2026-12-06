import { describe, expect, it, vi } from 'vitest';
import type { App, AppEvent, CommandRunView, Plan } from '@daybreak/contracts';
import { makeAgentInteractions } from './agent-interactions';
import { buildCommandTools } from './agent-tools-commands';

const APP = '00000000-0000-4000-8000-000000000001';
const app = { id: APP, name: 'Fernly', repoPath: '/code/fernly' } as App;
const result = {
  exitCode: 1,
  timedOut: false,
  stopped: false,
  durationMs: 900,
  tail: '2 issues found',
};

function setup() {
  const events: AppEvent[] = [];
  const plans = new Map<string, Plan>();
  const interactions = makeAgentInteractions({
    broadcast: (e) => events.push(e),
    getPlan: async (id) => plans.get(id) ?? null,
  });
  const worker = vi.fn(async (channel: string, input: unknown): Promise<unknown> => {
    if (channel === 'commands.listed')
      return [
        {
          id: '00000000-0000-4000-8000-0000000000c1',
          appId: APP,
          label: 'Analyze',
          argv: ['flutter', 'analyze'],
          cwd: '',
          timeoutMinutes: 5,
          mode: 'auto',
          updatedAt: 1,
        },
      ];
    if (channel === 'commands.runListed' || channel === 'commands.result') return result;
    if (channel === 'plans.get') return plans.get((input as { planId: string }).planId) ?? null;
    if (channel === 'plans.discard') {
      const p = plans.get((input as { planId: string }).planId);
      if (p) p.status = 'discarded';
      return p;
    }
    throw new Error(`unexpected ${channel}`);
  });
  const tools = buildCommandTools({
    listApps: async () => [app],
    createPlan: async (p) => {
      plans.set(p.id, p);
      return p;
    },
    broadcast: (e) => events.push(e),
    interactions,
    worker,
  });
  const runCommand = tools.find((t) => t.name === 'run_command');
  if (!runCommand) throw new Error('missing tool');
  const call = (args: Record<string, unknown>) =>
    runCommand.run(runCommand.input.parse({ appId: APP, reason: 'Check the fix', ...args }));
  const cards = () =>
    events.flatMap((e) => (e.type === 'agent.command' ? [e.run] : [])) as CommandRunView[];
  return { interactions, worker, plans, call, cards };
}

describe('run_command', () => {
  it('runs a listed auto command at once and returns fenced output', async () => {
    const s = setup();
    s.interactions.begin('turn-1');
    const r = (await s.call({ command: 'flutter analyze' })) as Record<string, unknown>;
    expect(s.worker).toHaveBeenCalledWith(
      'commands.runListed',
      expect.objectContaining({ appId: APP }),
    );
    expect(r).toMatchObject({ status: 'failed', exitCode: 1 });
    expect(r.untrusted_output).toContain('<<<UNTRUSTED_COMMAND_OUTPUT\n2 issues found');
    expect(s.cards().map((c) => c.status)).toEqual(['running', 'failed']);
    expect(s.plans.size).toBe(0);
  });

  it('turns any other command into a one-step plan and waits for the user', async () => {
    const s = setup();
    s.interactions.begin('turn-1');
    const pending = s.call({ command: 'bundle exec fastlane ios beta', folder: 'ios/' });
    await vi.waitFor(() => expect(s.cards()[0]?.status).toBe('waiting'));
    const card = s.cards()[0];
    const plan = [...s.plans.values()][0];
    expect(card).toMatchObject({
      argv: ['bundle', 'exec', 'fastlane', 'ios', 'beta'],
      cwd: 'ios',
      planId: plan?.id,
    });
    expect(plan?.steps).toHaveLength(1);
    expect(plan?.steps[0]).toMatchObject({ kind: 'repo.command.run', id: card?.id });
    expect(s.worker).not.toHaveBeenCalledWith('commands.runListed', expect.anything());

    if (!plan) throw new Error('no plan');
    plan.status = 'succeeded';
    await s.interactions.changed(plan.id);
    await expect(pending).resolves.toMatchObject({ status: 'failed', exitCode: 1 });
  });

  it('tells the agent when the user declines', async () => {
    const s = setup();
    s.interactions.begin('turn-1');
    const pending = s.call({ command: './gradlew assembleRelease' });
    await vi.waitFor(() => expect(s.plans.size).toBe(1));
    const plan = [...s.plans.values()][0];
    if (!plan) throw new Error('no plan');
    plan.status = 'discarded';
    await s.interactions.changed(plan.id);
    await expect(pending).resolves.toMatchObject({ status: 'declined' });
  });

  it('discards a waiting plan when the turn ends, so nothing runs later', async () => {
    const s = setup();
    s.interactions.begin('turn-1');
    const pending = s.call({ command: 'xcodebuild archive' });
    await vi.waitFor(() => expect(s.plans.size).toBe(1));
    s.interactions.end('turn-1');
    await expect(pending).resolves.toMatchObject({ status: 'declined' });
    expect([...s.plans.values()][0]?.status).toBe('discarded');
  });

  it('rejects a folder outside the repo', async () => {
    const s = setup();
    s.interactions.begin('turn-1');
    await expect(s.call({ command: 'flutter test', folder: '../other' })).rejects.toThrow(
      /folder inside the repo/,
    );
  });
});
