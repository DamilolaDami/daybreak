import { randomUUID } from 'node:crypto';
import type { Plan, PlanStep } from '@daybreak/contracts';

/**
 * Agent "write" tools call `add`. Nothing here has side effects: a plan is
 * data until a human approves it and `applyPlan` runs it (AGENTS.md §2.1).
 */
export class PlanBuilder {
  private readonly steps: PlanStep[] = [];

  private constructor(
    private readonly meta: {
      appId: string;
      kind: string;
      title: string;
      goal: string;
      now: number;
    },
  ) {}

  static start(meta: { appId: string; kind: string; goal: string; title?: string; now?: number }) {
    return new PlanBuilder({
      ...meta,
      title: meta.title ?? meta.goal,
      now: meta.now ?? Date.now(),
    });
  }

  add(step: {
    kind: string;
    input: unknown;
    destructive?: boolean;
    title?: string;
    detail?: string;
    change?: PlanStep['change'];
    group?: string;
  }): { stepId: string } {
    const id = randomUUID();
    this.steps.push({
      id,
      ordinal: this.steps.length,
      kind: step.kind,
      input: step.input,
      destructive: step.destructive ?? false,
      status: step.change === 'unchanged' ? 'skipped' : 'pending',
      title: step.title ?? step.kind,
      detail: step.detail ?? '',
      change: step.change ?? 'create',
      group: step.group ?? '',
    });
    return { stepId: id };
  }

  finalize(): Plan {
    return {
      id: randomUUID(),
      appId: this.meta.appId,
      kind: this.meta.kind,
      title: this.meta.title,
      goal: this.meta.goal,
      status: 'draft',
      steps: [...this.steps],
      confirmedDestructive: [],
      createdAt: this.meta.now,
      approvedAt: null,
    };
  }
}
