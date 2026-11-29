import {
  Children,
  cloneElement,
  isValidElement,
  useRef,
  type ComponentPropsWithRef,
  type ReactNode,
} from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';

type ItemProps = ComponentPropsWithRef<'li'> & { 'data-index'?: number };
export function MarkdownList({
  children,
  ordered = false,
  start = 1,
}: {
  children?: ReactNode;
  ordered?: boolean;
  start?: number;
}) {
  const items = Children.toArray(children).filter((child) => isValidElement<ItemProps>(child));
  const Tag = ordered ? 'ol' : 'ul';
  if (items.length <= 50)
    return (
      <Tag
        className={ordered ? 'chat-ordered-list' : 'chat-bullet-list'}
        {...(ordered ? { start } : {})}
      >
        {children}
      </Tag>
    );
  return <VirtualList items={items} ordered={ordered} start={start} />;
}
function VirtualList({
  items,
  ordered,
  start,
}: {
  items: ReturnType<typeof Children.toArray>;
  ordered: boolean;
  start: number;
}) {
  const parent = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual owns measurement (AGENTS.md §5.5).
  const virtual = useVirtualizer({
    count: items.length,
    getScrollElement: () => parent.current,
    estimateSize: () => 48,
    overscan: 4,
    initialRect: { width: 320, height: 300 },
  });
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <div
      ref={parent}
      className="chat-virtual-scroll"
      tabIndex={0}
      role="region"
      aria-label={`Scrollable ${ordered ? 'numbered' : 'bullet'} list, ${items.length} items`}
    >
      <Tag
        className={
          ordered ? 'chat-ordered-list chat-virtual-items' : 'chat-bullet-list chat-virtual-items'
        }
        style={{ height: virtual.getTotalSize() }}
        {...(ordered ? { start } : {})}
      >
        {virtual.getVirtualItems().map((row) => {
          const item = items[row.index];
          return isValidElement<ItemProps>(item)
            ? cloneElement(item, {
                key: row.key,
                ref: virtual.measureElement,
                'data-index': row.index,
                value: ordered ? start + row.index : undefined,
                style: {
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${row.start}px)`,
                },
              })
            : null;
        })}
      </Tag>
    </div>
  );
}

type TableSectionProps = ComponentPropsWithRef<'tbody'>;
export function MarkdownTable({ children }: { children?: ReactNode }) {
  const sections = Children.toArray(children);
  const body = sections.find(
    (section) => isValidElement<TableSectionProps>(section) && section.type === 'tbody',
  );
  const rows = isValidElement<TableSectionProps>(body)
    ? Children.toArray(body.props.children).filter(isValidElement)
    : [];
  if (rows.length <= 50)
    return (
      <div className="chat-table-scroll">
        <table className="chat-table">{children}</table>
      </div>
    );
  return <VirtualTable rows={rows} head={sections.filter((section) => section !== body)} />;
}
function VirtualTable({
  rows,
  head,
}: {
  rows: ReturnType<typeof Children.toArray>;
  head: ReactNode;
}) {
  const parent = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual owns measurement (AGENTS.md §5.5).
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parent.current,
    estimateSize: () => 42,
    overscan: 4,
    initialRect: { width: 320, height: 300 },
  });
  const visible = virtual.getVirtualItems();
  const before = visible[0]?.start ?? 0;
  const after = virtual.getTotalSize() - (visible.at(-1)?.end ?? 0);
  return (
    <div
      ref={parent}
      className="chat-table-scroll chat-virtual-scroll"
      tabIndex={0}
      role="region"
      aria-label={`Scrollable table, ${rows.length} rows`}
    >
      <table className="chat-table">
        {head}
        <tbody>
          <tr aria-hidden="true">
            <td colSpan={100} style={{ height: before, padding: 0 }} />
          </tr>
          {visible.map((row) => {
            const item = rows[row.index];
            return isValidElement<ComponentPropsWithRef<'tr'> & { 'data-index'?: number }>(item)
              ? cloneElement(item, {
                  key: row.key,
                  ref: virtual.measureElement,
                  'data-index': row.index,
                })
              : null;
          })}
          <tr aria-hidden="true">
            <td colSpan={100} style={{ height: after, padding: 0 }} />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
