import type { Plan, PlanRun, PlanStep } from '@daybreak/contracts';
import { appError, toAppError, type AuditLog, type Clock } from '@daybreak/core';

export interface PlanRepo {
  get(planId: string): Plan | null;
  setStatus(planId: string, status: Plan['status']): void;
  markStep(stepId: string, status: PlanStep['status'], detail?: unknown): void;
}

export type StepExecutor = (input: unknown, ctx: { idempotencyKey: string }) => Promise<unknown>;

export interface ApplyDeps {
  plans: PlanRepo;
  executors: Record<string, StepExecutor>;
  audit: AuditLog;
  clock: Clock;
  /** Step ids the user confirmed a second time. Destructive steps need it. */
  confirmedDestructive?: ReadonlySet<string>;
}

/**
 * The only code path that writes to a store or repo. Approved plans only;
 * finished steps are skipped so a partial plan can be re-applied, and each
 * step's id is its idempotency key.
 */
export async function applyPlan(planId: string, deps: ApplyDeps): Promise<PlanRun> {
  const plan = deps.plans.get(planId);
  if (!plan) throw appError('NOT_FOUND', 'Plan not found');
  if (plan.status !== 'approved' && plan.status !== 'partial') {
    throw appError('FORBIDDEN', 'Plan is not approved');
  }

  for (const step of plan.steps) {
    if (step.destructive && !deps.confirmedDestructive?.has(step.id)) {
      throw appError('FORBIDDEN', `Step ${step.ordinal + 1} is destructive and needs confirmation`);
    }
    if (!deps.executors[step.kind]) {
      throw appError('INVALID_INPUT', `No executor for step kind "${step.kind}"`);
    }
  }

  deps.plans.setStatus(planId, 'running');
  const finish = (status: PlanRun['status']): PlanRun => {
    deps.plans.setStatus(planId, status);
    return { planId, status, finishedAt: deps.clock.now() };
  };

  let doneCount = 0;
  for (const step of plan.steps) {
    if (step.status === 'done' || step.status === 'skipped') {
      doneCount++;
      continue;
    }
    deps.plans.markStep(step.id, 'running');
    const execute = deps.executors[step.kind] as StepExecutor;
    try {
      const result = await execute(step.input, { idempotencyKey: step.id });
      deps.plans.markStep(step.id, 'done', result);
      deps.audit.append({
        actor: 'user',
        action: `plan.step.${step.kind}`,
        target: `${plan.appId}/${planId}/${step.id}`,
        payload: step.input,
        result,
      });
      doneCount++;
    } catch (err) {
      const error = toAppError(err);
      deps.plans.markStep(step.id, 'failed', error);
      deps.audit.append({
        actor: 'user',
        action: `plan.step.${step.kind}.failed`,
        target: `${plan.appId}/${planId}/${step.id}`,
        payload: step.input,
        result: error,
      });
      return finish(doneCount === 0 ? 'failed' : 'partial');
    }
  }
  return finish('succeeded');
}
