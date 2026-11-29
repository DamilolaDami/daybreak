import { useId } from 'react';
import { Button, Dialog, IconButton } from '@daybreak/ui';
import { CloseIcon, PlanIcon } from '../../icons';
import { usePlans } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { PlanDetail } from './PlanDetail';
import { PlanList } from './PlanList';

/**
 * Plans live above the current page; opening one never navigates away from
 * chat. Wide windows show the list beside the plan; narrow ones show one at a time.
 */
export function PlanDialog() {
  const { planDialogOpen, selectedPlanId, openPlans, closePlan } = useUi();
  const titleId = useId();
  const plans = usePlans().data ?? [];
  const showing = selectedPlanId ?? null;

  return (
    <Dialog
      open={planDialogOpen}
      onClose={closePlan}
      labelledBy={titleId}
      className="flex h-[min(800px,calc(100vh-48px))] max-h-[calc(100vh-48px)] w-[min(1120px,calc(100vw-48px))] flex-col"
    >
      <h2 id={titleId} className="sr-only">
        {showing ? 'Review plan' : 'Plans'}
      </h2>
      <div className="@container flex min-h-0 flex-1 flex-col">
        <div className="grid min-h-0 flex-1 grid-cols-1 @min-[760px]:grid-cols-[296px_minmax(0,1fr)]">
          <aside
            aria-label="All plans"
            className={
              showing
                ? 'hidden min-h-0 border-r border-border bg-surface-1/70 @min-[760px]:flex @min-[760px]:flex-col'
                : 'flex min-h-0 flex-col border-r border-border bg-surface-1/70'
            }
          >
            <PlanList />
          </aside>

          <div className="relative flex min-h-0 flex-col">
            <div data-autofocus className="flex min-h-0 flex-1 flex-col">
              {showing ? (
                <PlanDetail key={showing} planId={showing} />
              ) : (
                <Placeholder count={plans.length} />
              )}
            </div>
            <div className="absolute top-3 right-3 z-20 flex items-center gap-1">
              {showing && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="@min-[760px]:hidden"
                  onClick={openPlans}
                >
                  All plans
                </Button>
              )}
              <IconButton label="Close plan" tipAlign="end" onClick={closePlan}>
                <CloseIcon />
              </IconButton>
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function Placeholder({ count }: { count: number }) {
  return (
    <div className="hidden h-full flex-col items-center justify-center px-10 text-center @min-[760px]:flex">
      <span
        aria-hidden="true"
        className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent/10 text-accent [&>svg]:size-5"
      >
        <PlanIcon />
      </span>
      <p className="text-[15px] font-semibold">
        {count ? 'Pick a plan to review' : 'Nothing to review'}
      </p>
      <p className="mt-1 max-w-[42ch] text-[13px] leading-5 text-fg-muted">
        Every change the agent proposes waits here. Nothing reaches a store until you approve it.
      </p>
    </div>
  );
}
