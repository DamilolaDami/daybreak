import type { PlanStatus } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { PlanIcon } from '../../icons';
import { usePlan } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { PLAN_STATUS } from '../plans/plan-status';

const ACTIONS: Record<PlanStatus, { label: string; tooltip: string }> = {
  draft: { label: 'Review plan', tooltip: 'Review every step before anything changes' },
  approved: { label: 'View progress', tooltip: 'Follow the approved plan as it applies' },
  running: { label: 'View progress', tooltip: 'See which changes have been applied' },
  succeeded: { label: 'View results', tooltip: 'See the changes this plan applied' },
  partial: {
    label: 'Review issues',
    tooltip: 'See what applied and which steps still need attention',
  },
  failed: { label: 'Review issues', tooltip: 'Inspect failed steps before deciding how to retry' },
  discarded: { label: 'View plan', tooltip: 'View the discarded plan' },
};

/** Saved chat proposals follow the current plan, including after reopening chat. */
export function PlanCard({
  plan,
}: {
  plan: { id: string; title: string; appName: string; summary: string };
}) {
  const openPlan = useUi((s) => s.openPlan);
  const query = usePlan(plan.id);
  const live = query.data;
  const current = live && !query.isError ? live : undefined;
  const status = current ? PLAN_STATUS[current.status] : undefined;
  const action = current ? ACTIONS[current.status] : undefined;
  const steps =
    current?.steps.filter((step) => step.change !== 'unchanged' && step.status !== 'skipped') ?? [];
  const done = steps.filter((step) => step.status === 'done').length;
  const failed = steps.filter((step) => step.status === 'failed').length;
  const title = live?.title ?? plan.title;
  const summary =
    current && current.status !== 'draft' && steps.length > 0
      ? `${done} of ${steps.length} changes applied${failed > 0 ? ` · ${failed} failed` : ''}`
      : plan.summary;

  return (
    <section aria-label={`Plan: ${title}`} className="card overflow-hidden">
      <div className="flex gap-3 px-3.5 py-3">
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent [&>svg]:size-4"
        >
          <PlanIcon />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] leading-5 font-semibold">{title}</p>
          <p className="mt-0.5 text-[12px] leading-5 text-fg-muted">{summary}</p>
          <p role="status" className="mt-1 flex items-center gap-1.5 text-[11.5px] text-fg-muted">
            {status && (
              <span aria-hidden="true" className={cn('size-1.5 rounded-full', status.dot)} />
            )}
            {query.isError
              ? 'Couldn’t load current plan status'
              : (status?.label ?? 'Loading current status…')}
          </p>
        </div>
      </div>
      <footer className="flex justify-end border-t border-border bg-surface-1/60 px-3.5 py-2.5">
        <Button
          size="sm"
          variant={
            current?.status === 'draft' ||
            current?.status === 'partial' ||
            current?.status === 'failed'
              ? 'primary'
              : 'secondary'
          }
          loading={query.isPending}
          tooltip={action?.tooltip ?? 'Open the plan to check its current status'}
          onClick={() => openPlan(plan.id)}
        >
          {action?.label ?? 'Open plan'}
        </Button>
      </footer>
    </section>
  );
}
