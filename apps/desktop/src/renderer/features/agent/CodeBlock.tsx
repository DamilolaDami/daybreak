import { useContext, useState } from 'react';
import { Button } from '@daybreak/ui';
import type { Components } from 'react-markdown';
import { useCopyText } from '../../lib/ipc';
import { MarkdownContext } from './markdown-context';
import { parseCardFence } from './rich/card-fences';
import { ChatCard } from './rich/ChatCard';

export function CodeBlock({ text, language }: { text: string; language?: string }) {
  const copy = useCopyText();
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <div className="chat-code">
      <div className="chat-code-header">
        <span>{language || 'Code'}</span>
        <Button
          size="sm"
          variant="ghost"
          className="min-w-20"
          loading={copy.isPending}
          disabledReason={
            text.length > 100_000 ? 'This block is too long to copy at once' : undefined
          }
          tooltip="Copy this code block as plain text"
          onClick={() => copy.mutate(text, { onSuccess: () => setCopied(text) })}
        >
          {copied === text ? 'Copied' : 'Copy code'}
        </Button>
      </div>
      <pre>
        <code>{text}</code>
      </pre>
      {copy.isError && (
        <p role="alert" className="chat-source text-danger">
          Couldn’t copy this block. Try again.
        </p>
      )}
    </div>
  );
}
/** Custom fences become cards only after the closing fence and schema validation. */
export const MarkdownPre: NonNullable<Components['pre']> = ({ children, node }) => {
  const context = useContext(MarkdownContext);
  const code = node?.children.find((child) => child.type === 'element' && child.tagName === 'code');
  if (!code || code.type !== 'element') return <pre>{children}</pre>;
  const classes = code.properties.className;
  const match = Array.isArray(classes)
    ? classes.find((value) => typeof value === 'string' && value.startsWith('language-'))
    : undefined;
  const language = typeof match === 'string' ? match.slice(9) : '';
  const text = code.children
    .map((child) => (child.type === 'text' ? child.value : ''))
    .join('')
    .replace(/\n$/, '');
  if (language === 'daybreak' && context.allowCards) {
    const raw = context.text.slice(
      node?.position?.start.offset ?? 0,
      node?.position?.end.offset ?? context.text.length,
    );
    const lines = raw.split(/\r?\n/);
    const opening = /^ {0,3}(`{3,}|~{3,})daybreak\s*$/.exec(lines[0] ?? '')?.[1];
    const ending = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines.at(-1) ?? '')?.[1];
    const closed = Boolean(
      opening &&
      ending &&
      lines.length > 1 &&
      opening[0] === ending[0] &&
      ending.length >= opening.length,
    );
    if (!closed && context.streaming)
      return (
        <div role="status" className="chat-card-pending">
          Preparing a card…
        </div>
      );
    const card = closed ? parseCardFence(text) : null;
    if (card) return <ChatCard card={card} />;
    return (
      <div className="chat-callout" data-tone="warning">
        <p>This card could not be displayed.</p>
        <details className="chat-details">
          <summary>View card source</summary>
          <CodeBlock text={text} language="json" />
        </details>
      </div>
    );
  }
  return <CodeBlock text={text} language={language} />;
};
