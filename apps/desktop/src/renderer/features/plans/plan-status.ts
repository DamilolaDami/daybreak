import type { Plan } from '@daybreak/contracts';

export const PLAN_STATUS: Record<Plan['status'], { dot: string; label: string }> = {
  draft: { dot: 'bg-accent', label: 'Needs review' },
  approved: { dot: 'bg-info', label: 'Starting' },
  running: { dot: 'bg-info', label: 'Applying' },
  succeeded: { dot: 'bg-success', label: 'Applied' },
  partial: { dot: 'bg-danger', label: 'Partly applied' },
  failed: { dot: 'bg-danger', label: 'Failed' },
  discarded: { dot: 'bg-fg/30', label: 'Discarded' },
};
