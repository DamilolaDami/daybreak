import { cloneElement, type ReactElement, type RefObject, type ComponentPropsWithRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { ChatMessage } from '../../lib/agent-parts';

type RowProps = ComponentPropsWithRef<'li'> & { 'data-index'?: number };
export function TranscriptMessages({
  messages,
  scrollElement,
  renderMessage,
}: {
  messages: ChatMessage[];
  scrollElement: RefObject<HTMLDivElement | null>;
  renderMessage(message: ChatMessage): ReactElement<RowProps>;
}) {
  const enabled = messages.length > 50;
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual owns measurement (AGENTS.md §5.5).
  const virtual = useVirtualizer({
    count: messages.length,
    enabled,
    getScrollElement: () => scrollElement.current,
    getItemKey: (index) => messages[index]?.id ?? index,
    estimateSize: () => 180,
    overscan: 4,
    initialRect: { width: 320, height: 600 },
    gap: 16,
  });
  if (!enabled)
    return (
      <ol aria-label="Conversation" className="flex flex-col gap-4">
        {messages.map(renderMessage)}
      </ol>
    );
  return (
    <ol aria-label="Conversation" className="relative" style={{ height: virtual.getTotalSize() }}>
      {virtual.getVirtualItems().map((row) => {
        const message = messages[row.index];
        if (!message) return null;
        return cloneElement(renderMessage(message), {
          key: message.id,
          ref: virtual.measureElement,
          'data-index': row.index,
          'aria-posinset': row.index + 1,
          'aria-setsize': messages.length,
          style: {
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            transform: `translateY(${row.start}px)`,
          },
        });
      })}
    </ol>
  );
}
