import { useMemo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MarkdownPre } from './CodeBlock';
import { MarkdownContext } from './markdown-context';
import { MarkdownList, MarkdownTable } from './MarkdownCollections';

/** Only user-clicked, plain HTTPS links leave the app; images never load remotely. */
export function safeMarkdownUrl(value: string): string | undefined {
  if (/^#user-content-fn(?:ref)?-[a-zA-Z0-9_-]+$/.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}
const COMPONENTS: Components = {
  pre: MarkdownPre,
  a: ({ href, children }) =>
    href ? (
      <a href={href} target="_blank" rel="noreferrer">
        {children}
        <span aria-hidden="true"> ↗</span>
      </a>
    ) : (
      <span>{children}</span>
    ),
  img: ({ alt }) => (
    <span className="chat-source">{alt ? `[Image: ${alt}]` : '[Image omitted]'}</span>
  ),
  input: ({ checked }) => (
    <span
      className="chat-task-state"
      role="img"
      aria-label={checked ? 'Completed' : 'Not completed'}
    >
      {checked ? '☑' : '☐'}
    </span>
  ),
  ul: ({ children }) => <MarkdownList>{children}</MarkdownList>,
  ol: ({ children, start }) => (
    <MarkdownList ordered start={start}>
      {children}
    </MarkdownList>
  ),
  table: MarkdownTable,
};
const PLUGINS = [remarkGfm];

/** GFM is rendered as React nodes: raw HTML and executable extensions are never enabled. */
export function Markdown({
  text,
  streaming = false,
  allowCards = true,
}: {
  text: string;
  streaming?: boolean;
  allowCards?: boolean;
}) {
  const context = useMemo(() => ({ text, streaming, allowCards }), [text, streaming, allowCards]);
  return (
    <MarkdownContext.Provider value={context}>
      <div className="chat-markdown">
        <ReactMarkdown
          remarkPlugins={PLUGINS}
          components={COMPONENTS}
          skipHtml
          urlTransform={safeMarkdownUrl}
        >
          {text}
        </ReactMarkdown>
      </div>
    </MarkdownContext.Provider>
  );
}
