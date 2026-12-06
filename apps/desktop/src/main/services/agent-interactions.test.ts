import { describe, expect, it, vi } from 'vitest';
import {
  AskUserInputSchema,
  type AppEvent,
  type AskUserRequest,
  type Plan,
} from '@daybreak/contracts';
import { makeAgentInteractions } from './agent-interactions';

const plan = (status: Plan['status'] = 'draft'): Plan => ({
  id: '11111111-1111-4111-8111-111111111111',
  appId: '22222222-2222-4222-8222-222222222222',
  kind: 'listing',
  title: 'Update listing',
  goal: '',
  status,
  confirmedDestructive: [],
  createdAt: 1,
  approvedAt: null,
  steps: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      ordinal: 0,
      kind: 'listing',
      input: { secret: 'must not leave worker' },
      destructive: false,
      status: status === 'succeeded' ? 'done' : 'pending',
      title: 'Change subtitle',
      detail: '',
      change: 'update',
      group: '',
    },
  ],
});
function setup() {
  const events: AppEvent[] = [];
  let current = plan();
  const broker = makeAgentInteractions({
    broadcast: (e) => events.push(e),
    getPlan: async () => current,
  });
  broker.begin('turn1');
  const request = () => {
    const event = events.findLast((e) => e.type === 'agent.question');
    if (event?.type !== 'agent.question') throw new Error('No question');
    return event.request;
  };
  const answer = (q: AskUserRequest) => ({
    requestId: q.requestId,
    turnId: q.turnId,
    answers: [{ picked: ['Weekly'], custom: null }],
    cancelled: false,
  });
  return {
    broker,
    events,
    request,
    answer,
    setPlan: (p: Plan) => {
      current = p;
    },
  };
}
const input = AskUserInputSchema.parse({
  questions: [{ question: 'Which cadence?', options: [{ label: 'Weekly' }, { label: 'Daily' }] }],
});

describe('interactive tool lifecycle', () => {
  it('waits for a validated answer, returns input without approving anything', async () => {
    const s = setup();
    const done = vi.fn();
    const result = s.broker.ask(input).then(done);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    const q = s.request();
    expect(() => s.broker.answer({ ...s.answer(q), turnId: 'stale' })).toThrow();
    expect(() =>
      s.broker.answer({ ...s.answer(q), answers: [{ picked: ['Invented'], custom: null }] }),
    ).toThrow();
    expect(() =>
      s.broker.answer({ ...s.answer(q), answers: [{ picked: ['Weekly', 'Daily'], custom: null }] }),
    ).toThrow();
    expect(s.broker.list()).toEqual([q]);
    expect(s.broker.answer(s.answer(q))).toEqual({ ok: true });
    await result;
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ status: 'answered' }));
    expect(s.broker.list()).toEqual([]);
    expect(() => s.broker.answer(s.answer(q))).toThrow();
  });
  it('supports written answers, multi-select, skip and cancellation without inventing consent', async () => {
    const s = setup();
    const waiting = s.broker.ask(input);
    const q = s.request();
    s.broker.answer({ ...s.answer(q), answers: [{ picked: [], custom: 'Every other week' }] });
    expect(await waiting).toMatchObject({ status: 'answered' });
    const first = input.questions[0];
    if (!first) throw new Error('No question');
    const multi = s.broker.ask({ questions: [{ ...first, multi_select: true }] });
    s.broker.answer({
      ...s.answer(s.request()),
      answers: [{ picked: ['Weekly', 'Daily'], custom: null }],
    });
    expect(await multi).toMatchObject({ status: 'answered' });
    const skipped = s.broker.ask(input);
    s.broker.answer({ ...s.answer(s.request()), answers: [], cancelled: true });
    expect(await skipped).toMatchObject({ status: 'skipped' });
    const cancelled = s.broker.ask(input);
    s.broker.end('turn1');
    expect(await cancelled).toMatchObject({ status: 'skipped' });
    await expect(s.broker.ask(input)).rejects.toThrow('No active chat');
  });
  it('waits through draft, approval and execution, then returns worker results only', async () => {
    const s = setup();
    const done = vi.fn();
    const waiting = s.broker.reviewPlan(plan(), 'App', 'One change').then(done);
    for (const status of ['draft', 'approved', 'running'] as const) {
      s.setPlan(plan(status));
      await s.broker.changed(plan().id);
      expect(done).not.toHaveBeenCalled();
    }
    s.setPlan(plan('succeeded'));
    await s.broker.changed(plan().id);
    await waiting;
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'succeeded', done: 1, failed: 0 }),
    );
    expect(JSON.stringify(done.mock.calls)).not.toContain('must not leave worker');
  });
  it.each(['partial', 'failed', 'discarded'] as const)(
    'returns %s accurately and ignores unrelated plan events',
    async (status) => {
      const s = setup();
      const done = vi.fn();
      const waiting = s.broker.reviewPlan(plan(), 'App', 'One change').then(done);
      s.setPlan(plan(status));
      await s.broker.changed('unrelated');
      expect(done).not.toHaveBeenCalled();
      await s.broker.changed(plan().id);
      await waiting;
      expect(done).toHaveBeenCalledWith(expect.objectContaining({ status }));
    },
  );
  it('cancels waiters and rejects overlapping turns', async () => {
    const s = setup();
    expect(() => s.broker.begin('turn2')).toThrow();
    const waiting = s.broker.reviewPlan(plan(), 'App', 'One change');
    s.broker.end('turn1');
    expect(await waiting).toMatchObject({ status: 'cancelled' });
    s.broker.begin('turn2');
    s.broker.end('turn1');
    expect(() => s.broker.begin('turn3')).toThrow();
  });
});

describe('unattended (scheduled) turns', () => {
  it('saves proposals as drafts without waiting, skips questions, and forgets it all at the end', async () => {
    const events: AppEvent[] = [];
    const broker = makeAgentInteractions({
      broadcast: (e) => events.push(e),
      getPlan: async () => plan(),
    });
    broker.begin('schedule-1', { unattended: true });
    expect(broker.isUnattended()).toBe(true);
    await expect(broker.reviewPlan(plan(), 'Tally', '3 replies')).resolves.toMatchObject({
      status: 'drafted',
      planId: plan().id,
    });
    await expect(
      broker.ask(
        AskUserInputSchema.parse({
          questions: [
            { question: 'Which tone?', options: [{ label: 'Warm' }, { label: 'Brief' }] },
          ],
        }),
      ),
    ).resolves.toMatchObject({ status: 'skipped' });
    expect(events).toEqual([]);
    expect(broker.draftedPlans()).toEqual([plan().id]);
    broker.end('schedule-1');
    expect(broker.isUnattended()).toBe(false);
    expect(broker.draftedPlans()).toEqual([]);
  });
});
