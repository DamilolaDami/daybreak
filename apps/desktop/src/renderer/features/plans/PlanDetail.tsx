import { useState } from 'react';
import type { PlanStep } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { AppErrorClient, usePlan, usePlanAction } from '../../lib/ipc';
import { ago } from '../../lib/time';
import { DiscardDialog } from './DiscardDialog';
import { PlanAppIcon, useAppLookup } from './plan-app';
import { planCopy } from './plan-copy';
import { Banner, StepStrip } from './plan-parts';
import { actionable, isSequence } from './plan-shape';
import { PLAN_STATUS } from './plan-status';
import { BatchSteps, SequenceSteps } from './PlanSteps';
import { AlreadyInPlace } from './StepRow';

const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function PlanDetail({ planId }: { planId: string }) {
  const q = usePlan(planId);
  const actions = usePlanAction();
  const appFor = useAppLookup();
  const [discarding, setDiscarding] = useState(false);
  const [confirmed, setConfirmed] = useState<string[]>([]);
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
  const sequence = isSequence(plan);
  const st = PLAN_STATUS[plan.status];
  const todo = actionable(plan.steps);
  const inPlace = plan.steps.filter((x) => x.change === 'unchanged');
  const included = todo.filter((x) => x.status !== 'skipped');
  const toConfirm = included.filter((x) => x.destructive);
  const unconfirmed = toConfirm.filter((x) => !confirmed.includes(x.id)).length;
  const done = todo.filter((x) => x.status === 'done').length;
  const failed = todo.filter((x) => x.status === 'failed');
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
          .filter((x) => (x.id === step.id ? x.status !== 'skipped' : x.status === 'skipped'))
          .map((x) => x.id),
      }),
    );
  const approve = () =>
    void run(() =>
      actions.approve.mutateAsync({
        planId: plan.id,
        confirmDestructive: toConfirm.map((x) => x.id).filter((id) => confirmed.includes(id)),
      }),
    );

  const progress = editable
    ? sequence
      ? todo.length === 1
        ? '1 step'
        : `${s(todo.length, 'step')}, in order`
      : `${included.length} of ${s(todo.length, 'change')} selected`
    : busy
      ? `Step ${Math.min(done + 1, included.length)} of ${included.length}…`
      : `${done} of ${included.length} done`;

  const stepProps = {
    steps: todo,
    editable,
    confirmed,
    onConfirm: (id: string, v: boolean) =>
      setConfirmed((c) => (v ? [...c, id] : c.filter((x) => x !== id))),
    onToggle: toggle,
    ...(retryable
      ? {
          onSkipFailed: (step: PlanStep) =>
            void run(() => actions.skipFailed.mutateAsync({ planId: plan.id, stepId: step.id })),
        }
      : {}),
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <header className="relative px-9 pt-10 pb-6">
          <div className="flex items-start gap-5 pr-24">
            <PlanAppIcon app={app} size={60} />
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium text-fg-muted">
                {appName} <span aria-hidden="true">·</span> drafted {ago(plan.createdAt)}
              </p>
              <h3 className="mt-1 text-[26px] leading-[1.12] font-bold tracking-[-0.03em] [overflow-wrap:anywhere] text-balance">
                {plan.title}
              </h3>
              {plan.goal && plan.goal !== plan.title && (
                <p className="mt-2 max-w-[68ch] text-[14px] leading-[1.55] text-fg-muted">
                  {plan.goal}
                </p>
              )}
            </div>
          </div>
          <div className="mt-5 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
              <span className="inline-flex items-center gap-2 font-semibold">
                <span aria-hidden="true" className={cn('size-2 rounded-full', st.dot)} />
                {st.label}
              </span>
              <span aria-live="polite" className="text-fg-muted tabular-nums">
                {progress}
              </span>
            </div>
            {!editable && <StepStrip steps={todo} draft={false} />}
          </div>
        </header>

        <div className="flex flex-col gap-7 px-9 pt-1 pb-10">
          {error && <Banner tone="danger" title={error} />}
          {editable && (
            <section
              aria-label="What happens"
              className="rounded-2xl bg-surface-1 px-5 py-4 text-[13px] leading-5"
            >
              <p className="font-medium">
                {copy.lead ?? `Daybreak makes these changes in ${copy.target} with your saved key.`}
              </p>
              <p className="mt-1 text-fg-muted">{copy.note}</p>
              {(!sequence || todo.length > 1) && (
                <p className="mt-1 text-fg-muted">
                  {sequence
                    ? 'If a step fails, the ones after it wait, and applying again picks up where it stopped.'
                    : 'Untick anything you’d rather leave out. Nothing changed since the plan was drafted is overwritten.'}
                </p>
              )}
            </section>
          )}
          {plan.status === 'succeeded' && (
            <Banner tone="success" title={copy.done.title} body={copy.done.body} />
          )}
          {retryable && (
            <Banner
              tone="danger"
              title={
                failed.length
                  ? `${s(failed.length, 'step')} didn’t go through`
                  : 'Failed steps skipped'
              }
              body={
                failed.length
                  ? 'Finished steps stay done. Fix what the error says, or skip the step, then try again: Daybreak only redoes what’s missing.'
                  : 'Apply the remaining steps to finish the plan.'
              }
            />
          )}

          {sequence ? <SequenceSteps {...stepProps} /> : <BatchSteps {...stepProps} />}
          <AlreadyInPlace steps={inPlace} />
        </div>
      </div>

      {(editable || retryable) && (
        <footer className="relative flex shrink-0 items-center gap-3 border-t border-border bg-bg/90 px-9 py-3.5 backdrop-blur">
          <p className="min-w-0 flex-1 truncate text-[12.5px] text-fg-muted">
            {editable
              ? unconfirmed
                ? `Tick the ${unconfirmed === 1 ? 'step' : `${unconfirmed} steps`} marked in red to go ahead`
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
                loading={actions.approve.isPending}
                {...(included.length === 0
                  ? { disabledReason: 'Tick at least one change' }
                  : unconfirmed
                    ? { disabledReason: 'Tick the step marked in red first' }
                    : {})}
                onClick={approve}
              >
                {copy.action(included.length, included)}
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
              {failed.length ? 'Try the failed steps again' : 'Apply the remaining steps'}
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
    </div>
  );
}
