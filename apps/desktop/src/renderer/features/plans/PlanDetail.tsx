import { useState } from 'react';
import type { PlanStep } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { AppErrorClient, usePlan, usePlanAction } from '../../lib/ipc';
import { ago } from '../../lib/time';
import { DiscardDialog } from './DiscardDialog';
import { ApproveDialog } from './ApproveDialog';
import { PlanAppIcon, useAppLookup } from './plan-app';
import { planCopy } from './plan-copy';
import { Banner, groupBy, HERO_WASH, StepStrip } from './plan-parts';
import { PLAN_STATUS } from './plan-status';
import { AlreadyInPlace, StepRow } from './StepRow';

export function PlanDetail({ planId }: { planId: string }) {
  const q = usePlan(planId);
  const actions = usePlanAction();
  const appFor = useAppLookup();
  const [discarding, setDiscarding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = q.data;
  if (!plan)
    return (
      <p role="status" className="p-10 text-[13px] text-fg-muted">
        {q.isError ? 'Could not load this plan.' : 'Loading…'}
      </p>
    );

  const app = appFor(plan.appId);
  const appName = app?.name ?? 'Removed app';
  const copy = planCopy(plan);
  const st = PLAN_STATUS[plan.status];
  const todo = plan.steps.filter((s) => s.change !== 'unchanged');
  const inPlace = plan.steps.filter((s) => s.change === 'unchanged');
  const included = todo.filter((s) => s.status !== 'skipped');
  const confirm = included.filter((s) => s.destructive).length;
  const done = todo.filter((s) => s.status === 'done').length;
  const failed = todo.filter((s) => s.status === 'failed');
  const groups = groupBy(todo, (s) => s.group || 'Changes');
  const editable = plan.status === 'draft';
  const retryable = plan.status === 'partial' || plan.status === 'failed';
  const busy = plan.status === 'running' || plan.status === 'approved';

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof AppErrorClient ? e.message : 'Something went wrong.');
    }
  };
  const toggle = (step: PlanStep) =>
    void run(() =>
      actions.setSkipped.mutateAsync({
        planId: plan.id,
        stepIds: todo
          .filter((s) => (s.id === step.id ? s.status !== 'skipped' : s.status === 'skipped'))
          .map((s) => s.id),
      }),
    );

  const progress = editable
    ? `${included.length} of ${todo.length} change${todo.length === 1 ? '' : 's'} selected`
    : busy
      ? `Applying ${Math.min(done + 1, included.length)} of ${included.length}…`
      : `${done} of ${included.length} applied`;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* ── Hero ── */}
        <header
          className="relative px-9 pt-10 pb-7"
          style={{
            backgroundImage: `radial-gradient(120% 140% at 0% 0%, color-mix(in oklab, ${HERO_WASH[plan.status]} 13%, transparent), transparent 62%)`,
          }}
        >
          <div className="flex items-start gap-5 pr-24">
            <PlanAppIcon app={app} size={60} />
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium text-fg-muted">
                {appName} <span aria-hidden="true">·</span> drafted {ago(plan.createdAt)}
              </p>
              <h3 className="mt-1 text-[26px] leading-[1.12] font-bold tracking-[-0.03em] text-balance">
                {plan.title}
              </h3>
              {plan.goal && plan.goal !== plan.title && (
                <p className="mt-2 max-w-[68ch] text-[14px] leading-[1.55] text-fg-muted">
                  {plan.goal}
                </p>
              )}
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
              <span className="inline-flex items-center gap-2 font-semibold">
                <span aria-hidden="true" className={cn('size-2 rounded-full', st.dot)} />
                {st.label}
              </span>
              <span aria-live="polite" className="text-fg-muted tabular-nums">
                {progress}
              </span>
              {inPlace.length > 0 && (
                <span className="text-fg-muted">
                  <span aria-hidden="true">·</span> {inPlace.length} already in place
                </span>
              )}
            </div>
            <StepStrip steps={todo} draft={editable} />
          </div>
        </header>

        <div className="flex flex-col gap-7 px-9 pt-2 pb-10">
          {error && <Banner tone="danger" title={error} />}
          {plan.status === 'succeeded' && (
            <Banner tone="success" title={copy.done.title} body={copy.done.body} />
          )}
          {retryable && (
            <Banner
              tone="danger"
              title={
                failed.length
                  ? `${failed.length} step${failed.length === 1 ? '' : 's'} didn’t go through`
                  : 'Failed steps skipped'
              }
              body={
                failed.length
                  ? 'Finished steps stay done. Fix what the error says, or skip the step, then retry: Daybreak only redoes what’s missing.'
                  : 'Apply the remaining steps to finish the plan.'
              }
            />
          )}

          {groups.map(([group, steps]) => (
            <section key={group} aria-label={group}>
              <h4 className="mb-2.5 flex items-baseline gap-2 text-[11.5px] font-semibold tracking-[0.05em] text-fg-muted uppercase">
                {group}
                <span className="font-normal tabular-nums">{steps.length}</span>
              </h4>
              <ol className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
                {steps.map((s, i) => (
                  <StepRow
                    key={s.id}
                    step={s}
                    editable={editable}
                    first={i === 0}
                    last={i === steps.length - 1}
                    onToggle={() => toggle(s)}
                    {...(retryable
                      ? {
                          onSkipFailed: () =>
                            void run(() =>
                              actions.skipFailed.mutateAsync({ planId: plan.id, stepId: s.id }),
                            ),
                        }
                      : {})}
                  />
                ))}
              </ol>
            </section>
          ))}

          <AlreadyInPlace steps={inPlace} />
        </div>
      </div>

      {(editable || retryable) && (
        <footer className="relative flex shrink-0 items-center gap-3 border-t border-border bg-bg/90 px-9 py-3.5 backdrop-blur">
          <p className="min-w-0 flex-1 truncate text-[12.5px] text-fg-muted">
            {editable
              ? confirm
                ? `${confirm} step${confirm === 1 ? '' : 's'} will ask for your confirmation`
                : `Goes to ${copy.target} once you approve`
              : failed.length
                ? `${failed.length} failed`
                : 'Ready to finish'}
          </p>
          {editable && (
            <>
              <Button variant="ghost" onClick={() => setDiscarding(true)}>
                Discard
              </Button>
              <Button
                variant="primary"
                className="px-4"
                {...(included.length === 0 ? { disabledReason: 'Tick at least one change' } : {})}
                onClick={() => setConfirming(true)}
              >
                {copy.action(included.length)}…
              </Button>
            </>
          )}
          {retryable && (
            <Button
              variant="primary"
              className="px-4"
              loading={actions.retry.isPending}
              onClick={() => void run(() => actions.retry.mutateAsync(plan.id))}
            >
              {failed.length ? 'Retry failed steps' : 'Apply the remaining steps'}
            </Button>
          )}
        </footer>
      )}

      {discarding && (
        <DiscardDialog
          busy={actions.discard.isPending}
          onClose={() => setDiscarding(false)}
          onDiscard={() =>
            void run(async () => {
              await actions.discard.mutateAsync(plan.id);
              setDiscarding(false);
            })
          }
        />
      )}
      {confirming && (
        <ApproveDialog
          plan={plan}
          appName={appName}
          count={included.length}
          onClose={() => setConfirming(false)}
          onApprove={(confirmDestructive) =>
            run(async () => {
              await actions.approve.mutateAsync({ planId: plan.id, confirmDestructive });
              setConfirming(false);
            })
          }
        />
      )}
    </div>
  );
}
