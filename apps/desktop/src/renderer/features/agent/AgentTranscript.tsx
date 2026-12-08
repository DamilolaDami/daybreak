import { ChatCard } from './rich/ChatCard';
import { useEffect, useRef, useState } from 'react';
import { TranscriptMessages } from './TranscriptMessages';
import type { AgentEngine } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import type { ChatMessage, MessagePart } from '../../lib/agent-parts';
import { QuestionCard } from './QuestionCard';
import { PlanCard } from './PlanCard';
import { CommandCard } from './CommandCard';
import { ProposalCard } from './ProposalCard';
import { MemoryCard } from './MemoryCard';
import { Markdown } from './Markdown';
import { ToolCard } from './ToolCard';
import { AgentMark } from './AgentMark';
import { engineLabel } from './agent-engine';
import { pendingQuestions } from './question-state';
import { InfoIcon } from '../../icons';

export function AgentTranscript({
  messages,
  pending,
  engine,
  onSuggest,
  canSend,
  suggestions,
}: {
  messages: ChatMessage[];
  pending: boolean;
  engine: AgentEngine;
  onSuggest: (s: string) => void;
  canSend: boolean;
  suggestions: string[];
}) {
  const waiting = pendingQuestions(messages).length > 0;
  const pane = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [showLatest, setShowLatest] = useState(false);
  useEffect(() => {
    const scroll = () => {
      if (following.current && pane.current)
        pane.current.scrollTo({ top: pane.current.scrollHeight, behavior: 'instant' });
    };
    scroll();
    if (!list.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(scroll);
    observer.observe(list.current);
    return () => observer.disconnect();
  }, [messages, pending, waiting]);

  if (messages.length === 0) {
    return (
      <div className="relative flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-y-auto px-4 pb-3">
        <div>
          <AgentMark engine={engine} size="md" className="mb-3" />
          <p className="text-[15px] font-semibold">Ask about your apps</p>
          <p className="mt-1 text-[13px] leading-5 text-fg-muted">
            Runs on {engineLabel(engine)} with your own sign-in. It can read and suggest; changes
            come back as plans for you to approve.
          </p>
        </div>
        <ul className="flex flex-col gap-1.5">
          {suggestions.map((s) => (
            <li key={s}>
              <Button
                variant="secondary"
                size="sm"
                className="h-auto w-full justify-start py-2 text-left leading-5 font-normal whitespace-normal"
                {...(canSend
                  ? {}
                  : { disabledReason: 'Pick an agent that is installed and signed in' })}
                onClick={() => onSuggest(s)}
              >
                {s}
              </Button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={pane}
        onScroll={() => {
          const node = pane.current;
          if (!node) return;
          following.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
          setShowLatest(!following.current);
        }}
        data-transcript-scroll
        className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-3"
      >
        <div ref={list}>
          <TranscriptMessages
            messages={messages}
            scrollElement={pane}
            renderMessage={(m) =>
              m.role === 'user' ? (
                <li key={m.id} className="flex justify-end">
                  <p className="chat-user-bubble">
                    <span className="sr-only">You: </span>
                    {m.parts[0]?.kind === 'text' ? m.parts[0].text : ''}
                  </p>
                </li>
              ) : (
                <li key={m.id} className="chat-assistant">
                  <p className="chat-assistant-header">
                    <AgentMark engine={m.engine} size="xs" />
                    {engineLabel(m.engine)}
                  </p>
                  {groupParts(
                    m.parts.filter(
                      (part) =>
                        !(
                          part.kind === 'tool' &&
                          ((part.name === 'ask_user' &&
                            m.parts.some((p) => p.kind === 'question')) ||
                            (part.name === 'present_in_chat' &&
                              m.parts.some((p) => p.kind === 'presentation')))
                        ),
                    ),
                  ).map((group, i) =>
                    Array.isArray(group) ? (
                      <div key={i} className="chat-activity">
                        {group.map((tool, j) => (
                          <ToolCard key={j} tool={tool} />
                        ))}
                      </div>
                    ) : (
                      <Part
                        key={i}
                        part={group}
                        streaming={!waiting && Boolean(m.pending) && group === m.parts.at(-1)}
                      />
                    ),
                  )}
                </li>
              )
            }
          />
          <div aria-live="polite" className="mt-3 min-h-5 text-[13px] text-fg-muted">
            {pending &&
              (waiting ? (
                <span>Waiting for your input</span>
              ) : (
                !isStreamingText(messages) && <ThinkingDots label={engineLabel(engine)} />
              ))}
          </div>
        </div>
      </div>
      {showLatest && (
        <div className="chat-jump-latest">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              following.current = true;
              pane.current?.scrollTo({ top: pane.current.scrollHeight, behavior: 'instant' });
              setShowLatest(false);
            }}
          >
            Jump to latest
          </Button>
        </div>
      )}
    </div>
  );
}

type ToolPart = Extract<MessagePart, { kind: 'tool' }>;

/** Consecutive tool calls read as one activity log, not a stack of rows. */
function groupParts(parts: MessagePart[]): (MessagePart | ToolPart[])[] {
  const out: (MessagePart | ToolPart[])[] = [];
  for (const part of parts) {
    const last = out.at(-1);
    if (part.kind === 'tool') {
      if (Array.isArray(last)) last.push(part);
      else out.push([part]);
    } else out.push(part);
  }
  return out;
}

/** While text is streaming the caret shows progress; dots cover the gaps. */
function isStreamingText(messages: ChatMessage[]) {
  const last = messages.at(-1);
  const part = last?.parts.at(-1);
  return Boolean(
    last?.pending &&
    part &&
    (part.kind === 'text' || (part.kind === 'tool' && part.status === 'running')),
  );
}

function Part({ part, streaming }: { part: MessagePart; streaming: boolean }) {
  switch (part.kind) {
    case 'text':
      return (
        <div className={cn('min-w-0', streaming && 'streaming-caret')}>
          <Markdown text={part.text} streaming={streaming} />
        </div>
      );
    case 'presentation':
      return <ChatCard card={part.card} />;
    case 'question':
      return (
        <QuestionCard
          request={part.request}
          {...(part.response ? { response: part.response } : {})}
        />
      );
    case 'tool':
      return <ToolCard tool={part} />;
    case 'proposal':
      return <ProposalCard proposal={part.proposal} state={part.state} />;
    case 'memory':
      return <MemoryCard proposal={part.proposal} state={part.state} />;
    case 'plan':
      return <PlanCard plan={part.plan} />;
    case 'command':
      return <CommandCard run={part.run} />;
    case 'error':
      return (
        <p role="alert" className="chat-error">
          <span aria-hidden="true" className="mt-0.5 [&>svg]:size-3.5">
            <InfoIcon />
          </span>
          {part.text}
        </p>
      );
  }
}

function ThinkingDots({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex gap-1" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-1.5 animate-pulse rounded-full bg-fg/40 motion-reduce:animate-none"
            style={{ animationDelay: `${i * 150}ms` }}
          />
        ))}
      </span>
      {label} is thinking…
    </span>
  );
}
