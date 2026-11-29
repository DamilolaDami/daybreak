import { Button, TextField, cn } from '@daybreak/ui';
import type { AskUserRequest } from '@daybreak/contracts';
import { CheckIcon, PencilIcon } from '../../icons';

export interface QuestionDraft {
  picked: string[];
  custom: string;
  customOpen: boolean;
}
export const emptyQuestionDraft = (
  question: AskUserRequest['questions'][number],
): QuestionDraft => ({
  picked: [],
  custom: '',
  customOpen: question.options.length === 0,
});
export const draftReady = (draft: QuestionDraft) =>
  draft.customOpen ? Boolean(draft.custom.trim()) : draft.picked.length > 0;

export function QuestionOptions({
  question,
  draft,
  onChange,
  busy,
}: {
  question: AskUserRequest['questions'][number];
  draft: QuestionDraft;
  onChange(value: QuestionDraft): void;
  busy: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      {question.multi_select && (
        <p className="-mt-1 mb-0.5 text-xs text-fg-muted">Choose all that apply</p>
      )}
      {question.options.map((option, i) => {
        const selected = !draft.customOpen && draft.picked.includes(option.label);
        return (
          <Button
            key={option.label}
            variant="secondary"
            aria-pressed={selected}
            {...(busy ? { disabledReason: 'Sending your response' } : {})}
            onClick={() =>
              onChange({
                ...draft,
                customOpen: false,
                picked: selected
                  ? draft.picked.filter((v) => v !== option.label)
                  : question.multi_select
                    ? [...draft.picked, option.label]
                    : [option.label],
              })
            }
            {...(i < 9 ? { 'aria-keyshortcuts': String(i + 1) } : {})}
            className={cn(
              'question-option h-auto w-full items-start justify-start gap-3 px-3 py-2.5 text-left whitespace-normal',
              selected && 'question-option-selected',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'question-option-marker',
                question.multi_select && 'question-option-marker-multi',
              )}
            >
              {selected ? <CheckIcon /> : i < 9 ? i + 1 : ''}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] leading-5 font-medium">
                {option.label}
                {option.recommended && <span className="question-option-tag">Recommended</span>}
              </span>
              {option.description && (
                <span className="mt-0.5 block text-xs leading-[1.45] font-normal text-fg-muted">
                  {option.description}
                </span>
              )}
            </span>
          </Button>
        );
      })}
      {!draft.customOpen ? (
        <Button
          variant="ghost"
          size="sm"
          className="h-8 justify-start gap-2 self-start text-xs"
          {...(busy ? { disabledReason: 'Sending your response' } : {})}
          onClick={() => onChange({ ...draft, picked: [], customOpen: true })}
        >
          <span aria-hidden="true" className="[&>svg]:size-3.5">
            <PencilIcon />
          </span>
          Write an answer
        </Button>
      ) : (
        <div className="question-custom">
          <TextField
            autoFocus
            label="Your answer"
            hint="Keep keys and passwords out of your answer"
            value={draft.custom}
            maxLength={4000}
            readOnly={busy}
            onChange={(e) => onChange({ ...draft, custom: e.target.value })}
          />
        </div>
      )}
    </div>
  );
}
