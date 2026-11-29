import type { AskUserRequest, AskUserResponse } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { CheckIcon, InfoIcon, SparkIcon } from '../../icons';
import { useQuestionUi } from './question-state';

/** A durable transcript record; the interactive form lives in the composer. */
export function QuestionCard({
  request,
  response,
}: {
  request: AskUserRequest;
  response?: AskUserResponse;
}) {
  const open = useQuestionUi((s) => s.open);
  const skipped = response?.cancelled;
  const count = request.questions.length;
  const state = !response ? 'waiting' : skipped ? 'skipped' : 'answered';
  return (
    <section
      aria-label={response ? 'Your answers' : 'Agent questions'}
      className="question-record"
      data-state={state}
    >
      <header className="question-record-head">
        <span aria-hidden="true" className="question-record-icon">
          {state === 'waiting' ? <SparkIcon /> : state === 'skipped' ? <InfoIcon /> : <CheckIcon />}
        </span>
        <h3 className="flex-1 font-semibold">
          {state === 'waiting'
            ? `${count === 1 ? 'A question' : `${count} questions`} for you`
            : state === 'skipped'
              ? 'Questions skipped'
              : `Answered ${count} question${count === 1 ? '' : 's'}`}
        </h3>
        {state === 'waiting' && (
          <Button
            variant="primary"
            size="sm"
            tooltip="Open the questions above the message box"
            onClick={() => open(request.requestId)}
          >
            Answer
          </Button>
        )}
      </header>
      <ol className="question-record-list">
        {request.questions.map((q, i) => {
          const answer = response?.answers[i];
          const text = [...(answer?.picked ?? []), answer?.custom].filter(Boolean).join(' · ');
          return (
            <li key={i} className="question-record-item">
              <span aria-hidden="true" className="question-record-num">
                {i + 1}
              </span>
              <div className="min-w-0">
                {q.header && (
                  <p className="text-[10.5px] font-semibold tracking-[0.06em] text-fg-muted uppercase">
                    {q.header}
                  </p>
                )}
                <p
                  className={
                    state === 'answered'
                      ? 'text-[12.5px] leading-5 text-fg-muted'
                      : 'text-[13px] leading-5 font-medium'
                  }
                >
                  {q.question}
                </p>
                {state === 'answered' ? (
                  <p className="question-answer whitespace-pre-wrap [overflow-wrap:anywhere]">
                    <CheckIcon />
                    <span>
                      <span className="sr-only">Your answer: </span>
                      {text || 'No answer recorded'}
                    </span>
                  </p>
                ) : (
                  <p className="sr-only">{skipped ? 'Skipped' : 'Waiting for your answer'}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {skipped && (
        <p className="border-t border-border px-3.5 py-2 text-xs text-fg-muted">
          No answers were sent.
        </p>
      )}
    </section>
  );
}
