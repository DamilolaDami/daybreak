import {
  AGE_RATING_FIELDS,
  AGE_RATING_GROUPS,
  type AgeRatingAnswers,
  type AppStoreSettings,
} from '@daybreak/contracts';
import { Button, TextField, cn } from '@daybreak/ui';
import { CheckIcon } from '../../icons';
import { Select } from '../settings/parts';
import { Segmented } from './Segmented';
import { isAnswered } from './age-rating';

type Field = (typeof AGE_RATING_FIELDS)[number];
type Value = AgeRatingAnswers[keyof AgeRatingAnswers];

/** One step per group, in the order Apple asks them; overrides come last. */
export const AGE_RATING_STEPS = AGE_RATING_GROUPS;
/** Short names so the whole stepper fits on one line. */
const SHORT: Record<(typeof AGE_RATING_GROUPS)[number]['id'], string> = {
  features: 'Features',
  content: 'Content',
  gambling: 'Gambling',
  kids: 'Kids',
  advanced: 'Overrides',
};

/**
 * The age-rating questionnaire, one group per step like App Store Connect.
 * An unanswered question stays unanswered (never quietly No).
 */
export function AgeRatingFields({
  current,
  answers,
  onAnswer,
  lock,
  step,
  onStep,
}: {
  current: AppStoreSettings;
  answers: AgeRatingAnswers;
  onAnswer: (key: Field['key'], value: Value) => void;
  lock: string | undefined;
  step: number;
  onStep: (step: number) => void;
}) {
  const valueOf = (f: Field): Value =>
    answers[f.key] !== undefined ? answers[f.key] : current.answers[f.key];
  const group = AGE_RATING_STEPS[step] ?? AGE_RATING_STEPS[0];
  if (!group) return null;
  const fields = AGE_RATING_FIELDS.filter((f) => f.group === group.id);
  // Kids and overrides are optional, so they never count as left to do.
  const optional = group.id === 'kids' || group.id === 'advanced';
  const left = optional ? 0 : fields.filter((f) => !isAnswered(valueOf(f))).length;
  const stepDone = (id: string) =>
    id !== 'kids' &&
    id !== 'advanced' &&
    AGE_RATING_FIELDS.filter((f) => f.group === id).every((f) => isAnswered(valueOf(f)));

  return (
    <div className="flex flex-col gap-5">
      <nav
        aria-label="Questionnaire steps"
        className="sticky -top-5 z-10 -mx-6 border-b border-border bg-bg px-6 py-3"
      >
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-2">
          {AGE_RATING_STEPS.map((g, i) => {
            const here = i === step;
            const done = stepDone(g.id);
            return (
              <li key={g.id} className="flex items-center gap-1">
                {i > 0 && <span aria-hidden="true" className="h-px w-4 bg-border" />}
                <Button
                  variant="ghost"
                  size="sm"
                  aria-current={here ? 'step' : undefined}
                  onClick={() => onStep(i)}
                  className={cn(
                    'gap-2 rounded-full! pr-3 pl-1.5 text-[12.5px]',
                    here ? 'bg-fg/[0.06] font-semibold text-fg' : 'text-fg-muted',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex size-5 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums [&>svg]:size-3',
                      here
                        ? 'bg-accent text-accent-fg'
                        : done
                          ? 'bg-success/15 text-success'
                          : 'bg-fg/[0.08] text-fg-muted',
                    )}
                  >
                    {done && !here ? <CheckIcon /> : i + 1}
                  </span>
                  {SHORT[g.id]}
                  {done && <span className="sr-only">, complete</span>}
                </Button>
              </li>
            );
          })}
        </ol>
      </nav>

      {step === 0 && (
        <p className="text-[13px] leading-5 text-fg-muted">
          Answer for the content and features people can reach in your app. Apple works out the
          rating from your answers. Anything left unanswered stays unanswered; it is never sent as
          No.
        </p>
      )}
      <section aria-labelledby={`age-step-${group.id}`}>
        <p className="text-[12px] font-medium text-fg-muted tabular-nums">
          Step {step + 1} of {AGE_RATING_STEPS.length}
          {optional ? ' · Optional' : left > 0 ? ` · ${left} left` : ' · All answered'}
        </p>
        <h3
          id={`age-step-${group.id}`}
          tabIndex={-1}
          className="mt-1 text-[18px] font-bold tracking-[-0.015em] outline-none"
        >
          {group.title}
        </h3>
        <p className="mt-1 text-[13px] text-fg-muted">{group.hint}</p>
        <div className="mt-4 flex flex-col divide-y divide-border rounded-xl border border-border bg-card px-4">
          {fields.map((f) => (
            <Question
              key={f.key}
              field={f}
              value={valueOf(f)}
              edited={answers[f.key] !== undefined}
              optional={optional}
              lock={lock}
              onAnswer={onAnswer}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function Question({
  field: f,
  value,
  edited,
  optional,
  lock,
  onAnswer,
}: {
  field: Field;
  value: Value;
  edited: boolean;
  /** Optional questions aren't flagged when left empty. */
  optional: boolean;
  lock: string | undefined;
  onAnswer: (key: Field['key'], value: Value) => void;
}) {
  const answered = isAnswered(value);
  if (f.kind === 'text')
    return (
      <div className="py-3">
        <TextField
          label={f.label}
          value={typeof value === 'string' ? value : ''}
          disabled={Boolean(lock)}
          onChange={(e) => onAnswer(f.key, e.target.value || null)}
        />
      </div>
    );
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[13px] font-medium">
          {f.label}
          {!answered && !optional && (
            <span className="inline-flex items-center gap-1.5 text-[12px] font-normal text-fg-muted">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
              Not answered
            </span>
          )}
          {edited && answered && (
            <span className="text-[12px] font-normal text-accent">Changed</span>
          )}
        </p>
        {f.hint && <p className="mt-0.5 text-[12px] text-fg-muted">{f.hint}</p>}
      </div>
      <div className={cn('shrink-0', lock && 'opacity-60')}>
        {f.kind === 'choice' ? (
          <Select
            label={f.label}
            value={typeof value === 'string' ? value : ''}
            disabled={Boolean(lock)}
            options={[{ value: '', label: 'Not answered' }, ...f.options]}
            onChange={(v) => onAnswer(f.key, v === '' ? null : v)}
          />
        ) : (
          <Segmented
            label={f.label}
            value={value === undefined || value === null ? null : String(value)}
            disabledReason={lock}
            options={f.options.map((o) => ({ id: o.value, label: o.label }))}
            onChange={(v) => onAnswer(f.key, f.kind === 'boolean' ? v === 'true' : v)}
          />
        )}
      </div>
    </div>
  );
}
