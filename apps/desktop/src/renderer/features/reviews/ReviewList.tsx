import { useEffect, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { App, Review } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { AppleGlyph, PlayGlyph } from '../../icons';
import { ago, fullDate } from '../../lib/time';
import { useUi } from '../../lib/ui-store';

export function ReviewList({
  items,
  showApp,
  appById,
  hasMore,
  loadingMore,
  loadMore,
}: {
  items: Review[];
  showApp: boolean;
  appById: Map<string, App>;
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual is the documented virtualizer (AGENTS.md §5.5); this component opts out of compiler memoization.
  const v = useVirtualizer({
    count: items.length + (hasMore ? 1 : 0),
    getScrollElement: () => scroller.current,
    estimateSize: () => 132,
    overscan: 6,
  });
  const rows = v.getVirtualItems();
  const lastIndex = rows.at(-1)?.index ?? 0;

  useEffect(() => {
    if (hasMore && !loadingMore && lastIndex >= items.length - 1) loadMore();
  }, [hasMore, loadingMore, lastIndex, items.length, loadMore]);

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
      <ol
        aria-label="Reviews"
        className="relative w-full max-w-[880px]"
        style={{ height: v.getTotalSize() }}
      >
        {rows.map((row) => {
          const r = items[row.index];
          return (
            <li
              key={row.key}
              data-index={row.index}
              ref={v.measureElement}
              className="absolute inset-x-0 px-8"
              style={{ transform: `translateY(${row.start}px)` }}
            >
              {r ? (
                <ReviewRow review={r} app={showApp ? (appById.get(r.appId) ?? null) : null} />
              ) : (
                <p className="py-6 text-center text-[13px] text-fg-muted">Loading more…</p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const STATUS: Record<Review['status'], { dot: string; label: string }> = {
  new: { dot: 'bg-accent', label: 'New' },
  drafted: { dot: 'bg-info', label: 'Draft ready' },
  replied: { dot: 'bg-success', label: 'Replied' },
  ignored: { dot: 'bg-fg/30', label: 'Ignored' },
};

function ReviewRow({ review: r, app }: { review: Review; app: App | null }) {
  const where = [r.territory, r.locale?.replace('_', '-')].filter(Boolean).join(' · ');
  return (
    <article className="border-b border-border py-4">
      <div className="flex items-center gap-3">
        <span
          role="img"
          aria-label={`${r.rating} out of 5 stars`}
          className="text-[13px] leading-none tracking-[1.5px]"
        >
          <span className="text-accent">{'★'.repeat(r.rating)}</span>
          <span className="text-fg/15">{'★'.repeat(5 - r.rating)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-fg-muted">
          <span aria-hidden="true" className={cn('size-1.5 rounded-full', STATUS[r.status].dot)} />
          {STATUS[r.status].label}
        </span>
        <time
          dateTime={new Date(r.createdAt).toISOString()}
          className="ml-auto text-[12px] text-fg-muted"
        >
          <span className="sr-only">{fullDate(r.createdAt)}</span>
          <span aria-hidden="true">{ago(r.createdAt)}</span>
        </time>
      </div>
      {r.title && <h3 className="mt-2 text-[14px] leading-5 font-semibold">{r.title}</h3>}
      <p className="mt-1 text-[13.5px] leading-[1.55] whitespace-pre-wrap text-fg/90 [overflow-wrap:anywhere]">
        {r.body}
      </p>
      <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-fg-muted">
        {app && <span className="font-medium text-fg/80">{app.name}</span>}
        <span className="inline-flex items-center gap-1 [&>svg]:size-3">
          {r.store === 'app_store' ? <AppleGlyph /> : <PlayGlyph />}
          {r.store === 'app_store' ? 'App Store' : 'Google Play'}
        </span>
        {r.category && <span>{r.category}</span>}
        {r.author && <span>{r.author}</span>}
        {where && <span>{where}</span>}
        {r.appVersion && <span>v{r.appVersion}</span>}
      </p>
      <Button
        size="sm"
        variant="ghost"
        className="mt-3 -ml-2"
        onClick={() => useUi.getState().openReview(r.id)}
      >
        {r.status === 'replied'
          ? 'View review'
          : r.status === 'drafted'
            ? 'Review reply draft'
            : 'Review & reply'}
      </Button>
    </article>
  );
}
