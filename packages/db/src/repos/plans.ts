import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Plan, PlanStep, PlanSummary } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { DB } from '../open';
import { plans, planSteps } from '../schema';

const toStep = (r: typeof planSteps.$inferSelect): PlanStep => ({
  id: r.id,
  ordinal: r.ordinal,
  kind: r.kind,
  input: r.inputJson,
  destructive: r.destructive,
  status: r.status,
  title: r.title,
  detail: r.detail,
  change: r.change,
  group: r.groupLabel,
  ...(r.resultJson != null ? { result: r.resultJson } : {}),
  ...(r.errorJson != null ? { error: r.errorJson } : {}),
});

/**
 * Plans and their steps. Status changes follow the lifecycle in the spec:
 * draft → approved → running → succeeded | partial | failed; a draft can be
 * discarded. Only `approve` (a user action over IPC) leaves draft.
 */
export function createPlanRepo(db: DB) {
  const get = (planId: string): Plan | null => {
    const p = db.select().from(plans).where(eq(plans.id, planId)).get();
    if (!p) return null;
    const steps = db
      .select()
      .from(planSteps)
      .where(eq(planSteps.planId, planId))
      .orderBy(asc(planSteps.ordinal))
      .all();
    return {
      id: p.id,
      appId: p.appId,
      kind: p.kind,
      title: p.title,
      goal: p.goal,
      status: p.status,
      steps: steps.map(toStep),
      confirmedDestructive: p.confirmedJson ?? [],
      createdAt: p.createdAt,
      approvedAt: p.approvedAt,
    };
  };
  const require = (planId: string) => {
    const p = get(planId);
    if (!p) throw appError('NOT_FOUND', 'Plan not found');
    return p;
  };

  return {
    get,

    create(plan: Plan): Plan {
      db.transaction((tx) => {
        tx.insert(plans)
          .values({
            id: plan.id,
            appId: plan.appId,
            kind: plan.kind,
            title: plan.title,
            goal: plan.goal,
            status: 'draft',
            createdAt: plan.createdAt,
          })
          .run();
        for (const s of plan.steps) {
          tx.insert(planSteps)
            .values({
              id: s.id,
              planId: plan.id,
              ordinal: s.ordinal,
              kind: s.kind,
              destructive: s.destructive,
              title: s.title,
              detail: s.detail,
              change: s.change,
              groupLabel: s.group,
              inputJson: s.input,
              // Nothing to do for a step that matches the store already.
              status: s.change === 'unchanged' ? 'skipped' : 'pending',
            })
            .run();
        }
      });
      return require(plan.id);
    },

    list(q: { appId?: string | undefined }): PlanSummary[] {
      const rows = db
        .select({
          id: plans.id,
          appId: plans.appId,
          kind: plans.kind,
          title: plans.title,
          status: plans.status,
          createdAt: plans.createdAt,
          steps: sql<number>`(select count(*) from plan_steps s where s.plan_id = "plans"."id" and s.status != 'skipped')`,
          done: sql<number>`(select count(*) from plan_steps s where s.plan_id = "plans"."id" and s.status = 'done')`,
          failed: sql<number>`(select count(*) from plan_steps s where s.plan_id = "plans"."id" and s.status = 'failed')`,
        })
        .from(plans)
        .where(q.appId ? eq(plans.appId, q.appId) : undefined)
        .orderBy(desc(plans.createdAt))
        .limit(100)
        .all();
      return rows.map((r) => ({
        ...r,
        steps: Number(r.steps),
        done: Number(r.done),
        failed: Number(r.failed),
      }));
    },

    /** Draft only: these step ids are skipped, every other pending step is kept. */
    setSkipped(planId: string, stepIds: string[]): Plan {
      const p = require(planId);
      if (p.status !== 'draft') throw appError('FORBIDDEN', 'Only a draft plan can be edited.');
      db.transaction((tx) => {
        const editable = p.steps.filter((s) => s.change !== 'unchanged').map((s) => s.id);
        if (editable.length) {
          tx.update(planSteps)
            .set({ status: 'pending' })
            .where(inArray(planSteps.id, editable))
            .run();
        }
        const skip = stepIds.filter((id) => editable.includes(id));
        if (skip.length)
          tx.update(planSteps).set({ status: 'skipped' }).where(inArray(planSteps.id, skip)).run();
      });
      return require(planId);
    },

    approve(planId: string, confirmDestructive: string[], now = Date.now()): Plan {
      const p = require(planId);
      if (p.status !== 'draft') throw appError('FORBIDDEN', 'This plan was already decided.');
      const missing = p.steps.filter(
        (s) => s.destructive && s.status === 'pending' && !confirmDestructive.includes(s.id),
      );
      if (missing.length)
        throw appError('FORBIDDEN', 'Confirm every destructive step before approving.');
      db.update(plans)
        .set({ status: 'approved', approvedAt: now, confirmedJson: confirmDestructive })
        .where(eq(plans.id, planId))
        .run();
      return require(planId);
    },

    discard(planId: string): Plan {
      const p = require(planId);
      if (p.status !== 'draft') throw appError('FORBIDDEN', 'Only a draft plan can be discarded.');
      db.update(plans).set({ status: 'discarded' }).where(eq(plans.id, planId)).run();
      return require(planId);
    },

    /** A partial/failed plan goes back to approved so the engine resumes it. */
    /** Give up on one failed step so a retry can finish the rest. */
    skipFailed(planId: string, stepId: string): Plan {
      const p = require(planId);
      if (p.status !== 'partial' && p.status !== 'failed')
        throw appError('FORBIDDEN', 'Only a step of a partial or failed plan can be skipped.');
      const step = p.steps.find((s) => s.id === stepId);
      if (step?.status !== 'failed')
        throw appError('INVALID_INPUT', 'Only a failed step can be skipped.');
      db.update(planSteps).set({ status: 'skipped' }).where(eq(planSteps.id, stepId)).run();
      return require(planId);
    },

    retry(planId: string): Plan {
      const p = require(planId);
      if (p.status !== 'partial' && p.status !== 'failed')
        throw appError('FORBIDDEN', 'Only a partial or failed plan can be retried.');
      db.transaction((tx) => {
        tx.update(planSteps)
          .set({ status: 'pending', errorJson: null })
          .where(and(eq(planSteps.planId, planId), eq(planSteps.status, 'failed')))
          .run();
        tx.update(plans).set({ status: 'approved' }).where(eq(plans.id, planId)).run();
      });
      return require(planId);
    },

    // ── PlanRepo port used by the apply engine ──
    setStatus(planId: string, status: Plan['status']): void {
      db.update(plans).set({ status }).where(eq(plans.id, planId)).run();
    },
    markStep(stepId: string, status: PlanStep['status'], detail?: unknown): void {
      db.update(planSteps)
        .set({
          status,
          ...(status === 'done' ? { resultJson: detail ?? null, errorJson: null } : {}),
          ...(status === 'failed' ? { errorJson: detail ?? null } : {}),
        })
        .where(eq(planSteps.id, stepId))
        .run();
    },
  };
}
export type PlanRepoImpl = ReturnType<typeof createPlanRepo>;
