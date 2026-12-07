import type { PlanStep } from '@daybreak/contracts';
import { groupBy } from './plan-parts';
import { StepRow } from './StepRow';

const CARD =
  'overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)]';

export interface StepsProps {
  steps: PlanStep[];
  editable: boolean;
  confirmed: string[];
  onConfirm: (id: string, v: boolean) => void;
  onToggle: (step: PlanStep) => void;
  onSkipFailed?: (step: PlanStep) => void;
}

/** Steps that run in order: one numbered timeline, phase labels where it moves on. */
export function SequenceSteps({ steps, editable, confirmed, onConfirm, onSkipFailed }: StepsProps) {
  return (
    <section aria-label="Steps, in order">
      <ol className={CARD}>
        {steps.map((s, i) => (
          <StepRow
            key={s.id}
            step={s}
            editable={editable}
            {...(steps.length > 1 ? { number: i + 1 } : {})}
            {...(s.group && s.group !== steps[i - 1]?.group ? { label: s.group } : {})}
            first={i === 0}
            last={i === steps.length - 1}
            confirmed={confirmed.includes(s.id)}
            onConfirm={(v) => onConfirm(s.id, v)}
            {...(onSkipFailed ? { onSkipFailed: () => onSkipFailed(s) } : {})}
          />
        ))}
      </ol>
    </section>
  );
}

/** Independent changes, grouped (by product, language, review): each can be left out. */
export function BatchSteps({
  steps,
  editable,
  confirmed,
  onConfirm,
  onToggle,
  onSkipFailed,
}: StepsProps) {
  return (
    <>
      {groupBy(steps, (s) => s.group || 'Changes').map(([group, list]) => (
        <section key={group} aria-label={group}>
          <h4 className="mb-2.5 flex items-baseline gap-2 text-[11.5px] font-semibold tracking-[0.05em] text-fg-muted uppercase">
            {group}
            {list.length > 1 && (
              <span aria-hidden="true" className="font-normal tabular-nums">
                · {list.length}
              </span>
            )}
          </h4>
          <ul className={CARD}>
            {list.map((s) => (
              <StepRow
                key={s.id}
                step={s}
                editable={editable}
                confirmed={confirmed.includes(s.id)}
                onConfirm={(v) => onConfirm(s.id, v)}
                onToggle={() => onToggle(s)}
                {...(onSkipFailed ? { onSkipFailed: () => onSkipFailed(s) } : {})}
              />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
