import { describe, expect, it, vi } from 'vitest';
import type { Plan, PlanStep } from '@daybreak/contracts';
import type { AuditEntry } from '@daybreak/core';
import { applyPlan, type ApplyDeps, type PlanRepo } from './apply';
import { PlanBuilder } from './plan-builder';

const APP = '00000000-0000-4000-8000-000000000001';

function memoryPlans(plan: Plan): PlanRepo & { plan: Plan } {
  const state = { plan: structuredClone(plan) };
  return {
    get plan() {
      return state.plan;
    },
    get: () => structuredClone(state.plan),
    setStatus: (_id, status) => void (state.plan.status = status),
    markStep: (id, status: PlanStep['status']) => {
      const s = state.plan.steps.find((x) => x.id === id);
      if (s) s.status = status;
    },
  };
}

function setup(opts: { status?: Plan['status']; destructive?: boolean } = {}) {
  const b = PlanBuilder.start({ appId: APP, kind: 'store-setup', goal: 'Add Pro' });
  b.add({ kind: 'subscription.upsert', input: { name: 'Pro Monthly' } });
  b.add({ kind: 'price.set', input: { usd: 4_990_000 }, destructive: opts.destructive ?? false });
  const plan = { ...b.finalize(), status: opts.status ?? 'approved' };
  const plans = memoryPlans(plan);
  const audit: AuditEntry[] = [];
  const deps: ApplyDeps = {
    plans,
    audit: { append: (e) => void audit.push(e) },
    clock: { now: () => 42 },
    executors: {
      'subscription.upsert': vi.fn(async () => ({ id: 'sub_1' })),
      'price.set': vi.fn(async () => ({ ok: true })),
    },
  };
  return { plan, plans, audit, deps };
}

describe('applyPlan', () => {
  it('refuses a draft plan', async () => {
    const { plan, deps } = setup({ status: 'draft' });
    await expect(applyPlan(plan.id, deps)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(deps.executors['subscription.upsert']).not.toHaveBeenCalled();
  });

  it('runs every step with its id as idempotency key and audits each', async () => {
    const { plan, plans, audit, deps } = setup();
    const run = await applyPlan(plan.id, deps);
    expect(run).toEqual({ planId: plan.id, status: 'succeeded', finishedAt: 42 });
    expect(plans.plan.status).toBe('succeeded');
    expect(deps.executors['subscription.upsert']).toHaveBeenCalledWith(
      { name: 'Pro Monthly' },
      { idempotencyKey: plan.steps[0]?.id },
    );
    expect(audit.map((a) => a.action)).toEqual([
      'plan.step.subscription.upsert',
      'plan.step.price.set',
    ]);
  });

  it('stops at a failure as partial, then resumes without redoing finished steps', async () => {
    const { plan, plans, deps } = setup();
    const price = vi
      .fn()
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValueOnce({ ok: true });
    deps.executors['price.set'] = price;

    expect((await applyPlan(plan.id, deps)).status).toBe('partial');
    expect(plans.plan.steps.map((s) => s.status)).toEqual(['done', 'failed']);

    expect((await applyPlan(plan.id, deps)).status).toBe('succeeded');
    expect(deps.executors['subscription.upsert']).toHaveBeenCalledTimes(1);
    expect(price).toHaveBeenCalledTimes(2);
  });

  it('requires a second confirmation for destructive steps', async () => {
    const { plan, deps } = setup({ destructive: true });
    await expect(applyPlan(plan.id, deps)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const step = plan.steps[1];
    const ok = await applyPlan(plan.id, {
      ...deps,
      confirmedDestructive: new Set([step?.id ?? '']),
    });
    expect(ok.status).toBe('succeeded');
  });
});
