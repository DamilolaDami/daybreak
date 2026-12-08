import { useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { PlanSummary } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { usePlans } from '../../lib/ipc';
import { ago } from '../../lib/time';
import { useUi } from '../../lib/ui-store';
import { PlanAppIcon, useAppLookup } from './plan-app';
import { PLAN_STATUS } from './plan-status';

const NEEDS_YOU = new Set<PlanSummary['status']>([
  'draft',
  'partial',
  'failed',
  'approved',
  'running',
]);

/** The rail: what's waiting for you first, then history. */
export function PlanList() {
  const plans = usePlans();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 px-5">
        <h3 className="text-[15px] font-semibold">Plans</h3>
        {plans.data && plans.data.length > 0 && (
          <span className="text-[13px] text-fg-muted tabular-nums">{plans.data.length}</span>
        )}
      </header>
      {plans.isPending ? (
        <p role="status" className="px-5 text-[13px] text-fg-muted">
          Loading plans…
        </p>
      ) : plans.isError ? (
        <div role="alert" className="flex flex-col items-start gap-2 px-5 text-[13px]">
          <p>Could not load plans.</p>
          <Button size="sm" variant="secondary" onClick={() => void plans.refetch()}>
            Try again
          </Button>
        </div>
      ) : plans.data.length === 0 ? (
        <div className="px-5 text-[13px] leading-5">
          <p className="font-medium">No plans yet</p>
          <p className="mt-1 text-fg-muted">
            Ask the agent to draft a change. Its chat card opens the plan here for your review.
          </p>
        </div>
      ) : plans.data.length > 50 ? (
        <VirtualPlans plans={plans.data} />
      ) : (
        <div className="relative min-h-0 flex-1 overflow-y-auto px-2.5 pb-4">
          <Group title="Needs you" plans={plans.data.filter((p) => NEEDS_YOU.has(p.status))} />
          <Group title="Earlier" plans={plans.data.filter((p) => !NEEDS_YOU.has(p.status))} />
        </div>
      )}
    </div>
  );
}

function Group({ title, plans }: { title: string; plans: PlanSummary[] }) {
  if (plans.length === 0) return null;
  return (
    <section aria-label={title} className="mb-3">
      <h4 className="flex h-7 items-center gap-2 px-2.5 text-[11px] font-semibold tracking-[0.06em] text-fg-muted uppercase">
        {title}
        <span className="font-normal tabular-nums">{plans.length}</span>
      </h4>
      <ul className="flex flex-col gap-0.5">
        {plans.map((p) => (
          <li key={p.id}>
            <PlanRow plan={p} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlanRow({ plan: p }: { plan: PlanSummary }) {
  const { openPlan, selectedPlanId } = useUi();
  const appFor = useAppLookup();
  const st = PLAN_STATUS[p.status];
  const active = p.id === selectedPlanId;
  return (
    <Button
      variant="ghost"
      aria-current={active ? 'true' : undefined}
      onClick={() => openPlan(p.id)}
      className={cn(
        'h-auto w-full items-start justify-start gap-3 rounded-xl px-2.5 py-2.5 text-left font-normal whitespace-normal text-fg',
        active && 'sidebar-active',
        p.status === 'discarded' && !active && 'opacity-60',
      )}
    >
      <span className="pt-px">
        <PlanAppIcon app={appFor(p.appId)} size={30} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="line-clamp-2 text-[13px] leading-[1.35] font-medium">{p.title}</span>
        <span className="flex items-center gap-1.5 text-[11.5px] whitespace-nowrap text-fg-muted">
          <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', st.dot)} />
          <span className="truncate">{st.label}</span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0">{ago(p.createdAt)}</span>
        </span>
      </span>
    </Button>
  );
}

function VirtualPlans({ plans }: { plans: PlanSummary[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual owns measurement (AGENTS.md §5.5).
  const virtual = useVirtualizer({
    count: plans.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 64,
    overscan: 5,
  });
  return (
    <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto px-2.5">
      <ul aria-label="Plans" className="relative" style={{ height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map((row) => {
          const plan = plans[row.index];
          return plan ? (
            <li
              key={plan.id}
              data-index={row.index}
              ref={virtual.measureElement}
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${row.start}px)` }}
            >
              <PlanRow plan={plan} />
            </li>
          ) : null;
        })}
      </ul>
    </div>
  );
}
