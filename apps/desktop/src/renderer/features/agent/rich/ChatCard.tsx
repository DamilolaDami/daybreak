import { useState } from 'react';
import type { ChatBlock, ChatCard as Card } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { useApps } from '../../../lib/ipc';
import { useAgent } from '../../../lib/agent-store';
import { Markdown } from '../Markdown';
import { ChatChart } from './ChatChart';
import { formatChatValue } from './format';
import { runChatAction } from './actions';

export function ChatCard({ card }: { card: Card }) {
  const apps = useApps();
  const busy = useAgent((state) => state.pending);
  const [error, setError] = useState<string | null>(null);
  return (
    <section aria-label={card.title} className="chat-card">
      <header className="chat-card-header">
        <h3>{card.title}</h3>
        {card.description && <p>{card.description}</p>}
      </header>
      <div className="chat-card-body">
        {card.blocks.map((block, index) => (
          <Block key={`${index}:${block.kind}`} block={block} />
        ))}
      </div>
      {card.sources.length > 0 && (
        <ol aria-label="Sources" className="chat-sources">
          {card.sources.map((source, index) => (
            <li key={index}>
              {source.url ? (
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.label}
                  <span aria-hidden="true"> ↗</span>
                </a>
              ) : (
                <span>{source.label}</span>
              )}
              {source.detail && <span> · {source.detail}</span>}
            </li>
          ))}
        </ol>
      )}
      <footer className="chat-card-footer">
        <p className="chat-provenance">
          {card.origin === 'tool' ? 'From tool results' : 'Agent presentation'}
          {card.presentedAt
            ? ` · ${new Date(card.presentedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
            : ''}
        </p>
        {card.actions.length > 0 && (
          <div role="group" aria-label={`Actions for ${card.title}`} className="chat-actions">
            {card.actions.map((action, index) => (
              <Button
                key={index}
                size="sm"
                tooltip={
                  action.hint ??
                  (action.kind === 'ask_agent'
                    ? 'Continue this investigation with the agent'
                    : action.kind === 'open_plan'
                      ? 'Open the plan; changes still require approval'
                      : 'Open this view in Daybreak')
                }
                disabledReason={
                  action.kind === 'ask_agent' && busy
                    ? 'Wait for the current agent turn to finish'
                    : undefined
                }
                onClick={() => setError(runChatAction(action, apps.data ?? []))}
              >
                {action.label}
              </Button>
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}
      </footer>
    </section>
  );
}
function Block({ block }: { block: ChatBlock }) {
  if (block.kind === 'markdown') return <Markdown text={block.text} allowCards={false} />;
  if (block.kind === 'chart') return <ChatChart chart={block} />;
  if (block.kind === 'metrics')
    return (
      <section aria-label="Metrics">
        <dl className="chat-metrics">
          {block.items.map((item, index) => (
            <div key={index}>
              <dt>{item.label}</dt>
              <dd>{formatChatValue(item.value, item.format)}</dd>
              {item.note && <p>{item.note}</p>}
            </div>
          ))}
        </dl>
        <p className="chat-source">{block.source}</p>
      </section>
    );
  if (block.kind === 'callout')
    return (
      <aside className="chat-callout" data-tone={block.tone} aria-label={block.title}>
        <h4>{block.title}</h4>
        <Markdown text={block.body} allowCards={false} />
      </aside>
    );
  if (block.kind === 'details')
    return (
      <details className="chat-details">
        <summary>{block.title}</summary>
        <div>
          <Markdown text={block.body} allowCards={false} />
        </div>
      </details>
    );
  if (block.kind === 'copyable') return <Copyable block={block} />;
  if (block.kind === 'checklist')
    return (
      <section aria-label={block.title}>
        <h4 className="chat-block-title">{block.title}</h4>
        <ul className="chat-checklist">
          {block.items.map((item, index) => (
            <li key={index}>
              <span
                role="img"
                className="chat-checklist-mark"
                data-status={item.status}
                aria-label={item.status}
              >
                {item.status === 'done' ? '✓' : item.status === 'blocked' ? '!' : '○'}
              </span>
              <div>
                <p>{item.label}</p>
                {item.detail && <p className="chat-source">{item.detail}</p>}
              </div>
            </li>
          ))}
        </ul>
      </section>
    );
  return (
    <section aria-label={block.title}>
      <div className="chat-table-scroll">
        <table className="chat-table">
          <caption>{block.title}</caption>
          <thead>
            <tr>
              {block.columns.map((column, index) => (
                <th key={index} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, index) => (
              <tr key={index}>
                {row.map((value, column) =>
                  column === 0 ? (
                    <th key={column} scope="row">
                      {value}
                    </th>
                  ) : (
                    <td key={column}>{value}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.source && <p className="chat-source">{block.source}</p>}
    </section>
  );
}

/** Copy goes through the browser clipboard API: no Node, nothing leaves the machine. */
function Copyable({ block }: { block: Extract<ChatBlock, { kind: 'copyable' }> }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  return (
    <section aria-label={block.title} className="chat-copyable">
      <div className="chat-copyable-head">
        <h4 className="chat-block-title">{block.title}</h4>
        <Button
          size="sm"
          variant="secondary"
          tooltip="Copy to the clipboard"
          onClick={() =>
            void navigator.clipboard.writeText(block.text).then(
              () => setState('copied'),
              () => setState('failed'),
            )
          }
        >
          {state === 'copied' ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <pre className="chat-copyable-text">{block.text}</pre>
      <p className="chat-source" aria-live="polite">
        {state === 'failed'
          ? 'Couldn’t copy. Select the text and copy it instead.'
          : (block.hint ?? '')}
      </p>
    </section>
  );
}
