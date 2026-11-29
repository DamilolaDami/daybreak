import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { AgentEngine, AgentEngineStatus } from '@daybreak/contracts';
import { Button, IconButton, cn } from '@daybreak/ui';
import { ArrowUpIcon } from '../../icons';
import { useAgent } from '../../lib/agent-store';
import { EngineMenu } from './EngineMenu';
import { engineLabel } from './agent-engine';
import { QuestionComposer } from './QuestionComposer';
import { pendingQuestions, useQuestionUi } from './question-state';

export function AgentComposer({
  engine,
  engines,
  onPickEngine,
  onSend,
  onRetryStatus,
  pending,
  unavailable,
}: {
  engine: AgentEngine;
  engines: AgentEngineStatus[] | undefined;
  onPickEngine: (e: AgentEngine) => void;
  onSend: (text: string) => void;
  onRetryStatus: () => void;
  pending: boolean;
  unavailable: string | undefined;
}) {
  const messages = useAgent((s) => s.messages);
  const questionUi = useQuestionUi();
  const questions = pendingQuestions(messages);
  const question = questions.find((q) => q.requestId === questionUi.selectedId) ?? questions[0];
  const expanded = Boolean(question && question.requestId !== questionUi.collapsedId);
  const resume = useRef<HTMLButtonElement>(null);
  const wasExpanded = useRef(false);
  useEffect(() => {
    if (wasExpanded.current && !expanded) {
      if (question) resume.current?.focus();
      else ref.current?.focus();
    }
    wasExpanded.current = expanded;
  }, [expanded, question]);
  const id = useId();
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  const blocked =
    unavailable ??
    (pending ? 'Wait for the current reply' : !text.trim() ? 'Type a message first' : undefined);

  const submit = () => {
    if (blocked) return;
    onSend(text.trim());
    setText('');
    ref.current?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div data-agent-composer className="shrink-0 px-3 pt-1 pb-3">
      {unavailable && !unavailable.startsWith('Checking') && (
        <div
          role="status"
          className="mb-2 flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-[12.5px] leading-5 text-fg-muted"
        >
          <span className="flex-1">{unavailable}</span>
          <Button variant="ghost" size="sm" className="-my-1 h-6 px-2" onClick={onRetryStatus}>
            Check again
          </Button>
        </div>
      )}
      <div className="card flex flex-col focus-within:ring-2 focus-within:ring-ring/60">
        {questions.map((q) => (
          <QuestionComposer
            key={q.requestId}
            request={q}
            engine={engine}
            expanded={expanded && q.requestId === question?.requestId}
            remaining={questions.length}
          />
        ))}
        {question && !expanded && (
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-accent" />
            <p className="min-w-0 flex-1 truncate text-xs text-fg-muted">
              Your answer is still needed
            </p>
            <Button
              ref={resume}
              data-resume-questions
              variant="ghost"
              size="sm"
              onClick={() => questionUi.open(question.requestId)}
            >
              Continue
            </Button>
          </div>
        )}
        <div hidden={expanded} className="flex flex-col [&[hidden]]:hidden">
          <label htmlFor={id} className="sr-only">
            Message {engineLabel(engine)}
          </label>
          <textarea
            id={id}
            ref={ref}
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            placeholder={`Ask ${engineLabel(engine)} about your apps…`}
            aria-describedby={`${id}-hint`}
            className="max-h-48 min-h-[68px] w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-[13.5px] leading-5 text-fg outline-none placeholder:text-fg-muted"
          />
          <span id={`${id}-hint`} className="sr-only">
            Enter to send, Shift+Enter for a new line.
          </span>
          <div className="flex items-center gap-2 px-2 pt-1 pb-2">
            <EngineMenu engine={engine} engines={engines} onPick={onPickEngine} locked={pending} />
            <span className="ml-auto text-[11px] text-fg-muted/80" aria-hidden="true">
              ↵ send · ⇧↵ new line
            </span>
            {pending ? (
              <Button size="sm" variant="ghost" onClick={() => void useAgent.getState().cancel()}>
                Stop
              </Button>
            ) : (
              <IconButton
                label="Send"
                shortcut="↵"
                size="sm"
                tipAlign="end"
                onClick={submit}
                {...(blocked ? { disabledReason: blocked } : {})}
                className={cn(
                  'rounded-full',
                  blocked
                    ? 'bg-surface-2'
                    : 'bg-accent text-accent-fg hover:bg-accent/90 hover:text-accent-fg',
                )}
              >
                <ArrowUpIcon />
              </IconButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
