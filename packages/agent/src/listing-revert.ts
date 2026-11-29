import { z } from 'zod';
import type { Plan } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { LISTING_STEP } from './listing-plan';
import { PlanBuilder } from './plan-builder';

const ListingInput = z.object({
  target: z.enum(['version', 'info']),
  localizationId: z.string().min(1),
  field: z.enum(['name', 'subtitle', 'promotionalText', 'description', 'keywords', 'whatsNew']),
  before: z.string().nullable(),
  after: z.string(),
  label: z.string().optional(),
  revertOf: z.string().optional(),
});
const Changed = z.object({ changed: z.boolean() }).partial();

const short = (s: string | null, n = 90) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > n ? `“${t.slice(0, n - 1)}…”` : `“${t}”`) : 'empty';
};

/** Listing steps of a plan that actually changed App Store Connect. */
export function revertableSteps(plan: Plan) {
  return plan.steps.flatMap((s) => {
    if (s.kind !== LISTING_STEP || s.status !== 'done') return [];
    if (Changed.safeParse(s.result).data?.changed === false) return [];
    const input = ListingInput.safeParse(s.input);
    return input.success ? [{ step: s, input: input.data }] : [];
  });
}

/** Whether `plan` is itself an undo, and of which plan. */
export const revertOf = (plan: Pick<Plan, 'steps'>): string | null => {
  for (const s of plan.steps) {
    const r = ListingInput.safeParse(s.input);
    if (s.kind === LISTING_STEP && r.success && r.data.revertOf) return r.data.revertOf;
  }
  return null;
};

/**
 * A draft that puts each changed listing field back to what it was. It's an
 * ordinary plan: the executor still refuses if someone edited the text in App
 * Store Connect since, and nothing runs until the user approves it.
 */
export function buildListingRevertPlan(plan: Plan): Plan {
  if (plan.kind !== 'listing')
    throw appError('INVALID_INPUT', 'Only listing edits can be undone from Daybreak.');
  if (plan.status !== 'succeeded' && plan.status !== 'partial')
    throw appError('INVALID_INPUT', 'Only an applied plan can be undone.');
  const steps = revertableSteps(plan);
  if (steps.length === 0)
    throw appError(
      'INVALID_INPUT',
      'Nothing in this plan changed the listing, so there’s nothing to undo.',
    );

  const out = PlanBuilder.start({
    appId: plan.appId,
    kind: 'listing',
    title: `Undo “${plan.title}”`,
    goal: 'Put the listing text back to what it was before',
  });
  for (const { step, input } of steps) {
    const label = input.label ?? input.field;
    out.add({
      kind: LISTING_STEP,
      input: {
        target: input.target,
        localizationId: input.localizationId,
        field: input.field,
        before: input.after,
        after: input.before ?? '',
        label,
        revertOf: plan.id,
      },
      change: 'update',
      group: step.group,
      title: `Put back the ${label.toLowerCase()}`,
      detail: `${short(input.after)} → ${short(input.before)}`,
    });
  }
  return out.finalize();
}
