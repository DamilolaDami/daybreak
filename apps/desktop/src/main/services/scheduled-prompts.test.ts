import { describe, expect, it, vi } from 'vitest';
import type { App, AppEvent, ScheduledPrompt } from '@daybreak/contracts';
import { makeAgentInteractions } from './agent-interactions';
import { makeScheduledPrompts, scheduledMessage } from './scheduled-prompts';

const app = { id: '00000000-0000-4000-8000-0000000000a1', name: 'Tally' } as App;
const schedule: ScheduledPrompt = {
  id: '00000000-0000-4000-8000-0000000000d1',
  prompt: 'Draft replies to all 1–2★ reviews',
  appId: app.id,
  engine: 'codex',
  cadence: { every: 'week', weekday: 1, hour: 9 },
  enabled: true,
  createdAt: 1,
  lastRun: { at: 2, status: 'running', summary: '', planIds: [] },
  nextRunAt: null,
};

function setup(claimed: ScheduledPrompt | null = schedule) {
  const events: AppEvent[] = [];
  const interactions = makeAgentInteractions({
    broadcast: () => undefined,
    getPlan: async () => null,
  });
  const calls: [string, unknown][] = [];
  let finished: () => void = () => undefined;
  const done = new Promise<void>((r) => (finished = r));
  const worker = vi.fn(async (channel: string, input: unknown) => {
    calls.push([channel, input]);
    if (channel === 'schedules.claimDue' || channel === 'schedules.claim')
      return { schedule: claimed, reason: claimed ? null : 'Nothing due' };
    if (channel === 'agent.send') {
      // The agent drafts one plan during the turn.
      await interactions.reviewPlan({ id: 'plan-1' } as never, 'Tally', '4 replies');
      return {
        text: 'Drafted 4 replies for Tally.',
        sessionId: 's',
        usage: { inputTokens: 1, outputTokens: 1 },
        durationMs: 1,
      };
    }
    if (channel === 'schedules.finish') finished();
    return { ok: true };
  });
  const runner = makeScheduledPrompts({
    worker,
    interactions,
    listApps: async () => [app],
    broadcast: (e) => events.push(e),
    warn: () => undefined,
  });
  return { runner, calls, events, interactions, done };
}

describe('scheduled prompt runner', () => {
  it('runs a due prompt unattended, records its drafts and announces them', async () => {
    const { runner, calls, events, interactions, done } = setup();
    await runner.tick();
    await done;
    const send = calls.find(([c]) => c === 'agent.send')?.[1] as {
      engine: string;
      message: string;
      sessionId: null;
    };
    expect(send.engine).toBe('codex');
    expect(send.sessionId).toBeNull();
    expect(send.message).toContain('Draft replies to all 1–2★ reviews');
    expect(send.message).toContain('appId 00000000-0000-4000-8000-0000000000a1');
    expect(calls.find(([c]) => c === 'schedules.finish')?.[1]).toEqual({
      id: schedule.id,
      status: 'drafted',
      summary: 'Drafted 4 replies for Tally.',
      planIds: ['plan-1'],
    });
    await vi.waitFor(() =>
      expect(events).toContainEqual(
        expect.objectContaining({
          type: 'schedule.finished',
          status: 'drafted',
          planIds: ['plan-1'],
        }),
      ),
    );
    expect(interactions.currentTurn()).toBeNull();
  });

  it('waits while the user is chatting, and says why Run now didn’t start', async () => {
    const { runner, calls, interactions } = setup();
    interactions.begin('chat');
    await expect(runner.runNow({ id: schedule.id })).resolves.toEqual({
      started: false,
      reason: 'The agent is busy. Try again when the chat is done.',
    });
    expect(calls).toEqual([]);
    interactions.end('chat');
    const idle = setup(null);
    await expect(idle.runner.runNow({ id: schedule.id })).resolves.toEqual({
      started: false,
      reason: 'Nothing due',
    });
  });

  it('frames the prompt for a run nobody is watching', () => {
    const m = scheduledMessage(schedule, null);
    expect(m).toMatch(/^\[Daybreak: scheduled task/);
    expect(m).toContain('nothing is approved or applied');
    expect(m.endsWith('\n\nDraft replies to all 1–2★ reviews')).toBe(true);
  });
});
