import { useEffect, useId, useRef, useState } from 'react';
import type { AgentEngine, AskUserRequest } from '@daybreak/contracts';
import { Button, IconButton } from '@daybreak/ui';
import { ArrowLeftIcon, ChevronIcon } from '../../icons';
import { useAnswerQuestion } from '../../lib/ipc';
import { useAgent } from '../../lib/agent-store';
import { AgentMark } from './AgentMark';
import { draftReady, emptyQuestionDraft, QuestionOptions } from './QuestionOptions';
import { useQuestionUi } from './question-state';

/** The composer grows upward around the question, leaving chat as its context. */
export function QuestionComposer({
  request,
  engine,
  expanded,
  remaining,
}: {
  request: AskUserRequest;
  engine: AgentEngine;
  expanded: boolean;
  remaining: number;
}) {
  const answer = useAnswerQuestion();
  const ui = useQuestionUi();
  const [drafts, setDrafts] = useState(() => request.questions.map(emptyQuestionDraft));
  const [index, setIndex] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const question = request.questions[index];
  const draft = drafts[index];
  const last = index === request.questions.length - 1;
  const ready = draft ? draftReady(draft) : false;
  useEffect(() => {
    if (expanded) heading.current?.focus({ preventScroll: true });
  }, [expanded, index, ui.focusVersion]);
  if (!question || !draft) return null;
  const send = (cancelled: boolean) => {
    if (answer.isPending || (!cancelled && !drafts.every(draftReady))) return;
    const response = {
      requestId: request.requestId,
      turnId: request.turnId,
      cancelled,
      answers: cancelled
        ? []
        : drafts.map((d) => ({
            picked: d.customOpen ? [] : d.picked,
            custom: d.customOpen ? d.custom.trim() : null,
          })),
    };
    answer.mutate(response, { onSuccess: () => useAgent.getState().onAnswer(response) });
  };
  const minimize = () => {
    ui.minimize(request.requestId);
  };
  return (
    <div
      className="composer-question-reveal"
      data-expanded={expanded}
      aria-hidden={!expanded}
      inert={!expanded}
    >
      <div className="min-h-0 overflow-hidden">
        <form
          ref={form}
          aria-label="Answer agent questions"
          className="flex min-h-0 flex-col"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.defaultPrevented) {
              e.preventDefault();
              minimize();
              return;
            }
            // 1–9 pick an option, unless the user is typing an answer.
            const typing =
              e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
            const n = Number(e.key);
            const option = question.options[n - 1];
            if (typing || e.metaKey || e.ctrlKey || e.altKey || !option || answer.isPending) return;
            e.preventDefault();
            const on = !draft.customOpen && draft.picked.includes(option.label);
            const picked = on
              ? draft.picked.filter((v) => v !== option.label)
              : question.multi_select
                ? [...draft.picked, option.label]
                : [option.label];
            setDrafts((prev) =>
              prev.map((d, i) => (i === index ? { ...d, customOpen: false, picked } : d)),
            );
          }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready || answer.isPending) return;
            if (last) send(false);
            else setIndex((i) => i + 1);
          }}
        >
          <header className="flex items-center gap-2.5 px-4 pt-3 pb-2">
            <AgentMark engine={engine} size="sm" />
            <p className="min-w-0 flex-1 text-[12px] font-semibold">
              {engine === 'claude' ? 'Claude' : 'Codex'} needs your input
            </p>
            <span
              className="text-[11px] text-fg-muted tabular-nums"
              aria-label={`Question ${index + 1} of ${request.questions.length}`}
            >
              {index + 1} / {request.questions.length}
            </span>
            <IconButton
              label="Minimize questions"
              tipSide="bottom"
              shortcut="Esc"
              size="sm"
              tipAlign="end"
              onClick={minimize}
            >
              <ChevronIcon />
            </IconButton>
          </header>
          <div className="flex gap-1.5 px-4" aria-hidden="true">
            {drafts.map((d, i) => (
              <span
                key={i}
                className={`question-progress ${i === index ? 'question-progress-current' : draftReady(d) ? 'question-progress-done' : ''}`}
              />
            ))}
          </div>
          <div className="question-composer-body" aria-busy={answer.isPending}>
            {question.header && (
              <p className="mb-1.5 text-[10px] font-semibold tracking-wide text-fg-muted uppercase">
                {question.header}
              </p>
            )}
            <h3
              ref={heading}
              tabIndex={-1}
              id={id}
              className="mb-3 text-[15px] leading-6 font-semibold tracking-[-0.01em] text-balance outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {question.question}
            </h3>
            <div role="group" aria-labelledby={id}>
              <QuestionOptions
                key={index}
                question={question}
                draft={draft}
                busy={answer.isPending}
                onChange={(value) =>
                  setDrafts((prev) => prev.map((d, i) => (i === index ? value : d)))
                }
              />
            </div>
            {answer.isError && (
              <p role="alert" className="mt-3 text-xs leading-5 text-danger">
                Your answers weren’t sent. They’re still here—try again.
              </p>
            )}
          </div>
          <footer className="flex items-center gap-2 border-t border-border px-3 py-2.5">
            {index > 0 && (
              <Button
                variant="ghost"
                size="sm"
                {...(answer.isPending ? { disabledReason: 'Sending your response' } : {})}
                onClick={() => setIndex((i) => i - 1)}
              >
                <span aria-hidden="true" className="[&>svg]:size-3.5">
                  <ArrowLeftIcon />
                </span>
                Back
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              {...(answer.isPending ? { disabledReason: 'Sending your response' } : {})}
              onClick={() => send(true)}
            >
              Skip
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={answer.isPending}
              {...(!ready ? { disabledReason: 'Choose an option or write an answer' } : {})}
            >
              {last ? 'Send answers' : 'Next'}
              <span aria-hidden="true">{last ? '↵' : '→'}</span>
            </Button>
          </footer>
          {remaining > 1 && (
            <p className="px-4 pb-3 text-[11px] text-fg-muted">
              {remaining - 1} more request{remaining > 2 ? 's' : ''} waiting
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
