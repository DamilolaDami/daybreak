import type { PlanSummary } from '@daybreak/contracts';
import { usePlans } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';

/** Plans the user still has to act on: review, or retry after a failed apply. */
export const isWaiting = (p: PlanSummary) => ['draft', 'partial', 'failed'].includes(p.status);

/**
 * "N plans need you" should land on one of them, not on an empty "pick a plan"
 * screen. Opens the first waiting plan (the list's order), else the list.
 */
export function useOpenWaitingPlans() {
  const plans = usePlans().data ?? [];
  const { openPlan, openPlans } = useUi();
  const first = plans.find(isWaiting);
  return () => (first ? openPlan(first.id) : openPlans());
}
