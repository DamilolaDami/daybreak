import { useEffect, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { App, Review } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { AppleGlyph, PlayGlyph } from '../../icons';
import { ago, fullDate } from '../../lib/time';
import { countryName, flagOf, regionOf } from '../../lib/flags';
import { useListing } from '../../lib/ipc';
import { AppIcon } from '../app/AppPage';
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
    estimateSize: () => 200,
    overscan: 6,
  });
  const rows = v.getVirtualItems();
  const lastIndex = rows.at(-1)?.index ?? 0;

  useEffect(() => {
    if (hasMore && !loadingMore && lastIndex >= items.length - 1) loadMore();
  }, [hasMore, loadingMore, lastIndex, items.length, loadMore]);

  return (
    <div ref={scroller} className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
      <ol
        aria-label="Reviews"
        className="relative w-full max-w-[880px] pt-4"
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
  const region = regionOf(r.territory, r.locale);
  const linked = Boolean(app?.ascAppId);
  const icon = useListing(app && linked ? app.id : null).data?.iconUrl ?? null;
  return (
    <article className="relative isolate mb-3 overflow-hidden rounded-[22px] border border-border bg-card px-6 pt-5 pb-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-shadow duration-200 hover:shadow-[0_1px_2px_rgb(0_0_0/0.04),0_20px_40px_-26px_rgb(0_0_0/0.26)] motion-reduce:transition-none">
      <div className="flex items-center gap-2.5 text-[12px] text-fg-muted">
        {app && (
          <span className="inline-flex min-w-0 items-center gap-2 font-medium text-fg/85">
            <AppIcon name={app.name} url={icon} />
            <span className="truncate">{app.name}</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1 [&>svg]:size-3">
          {r.store === 'app_store' ? <AppleGlyph /> : <PlayGlyph />}
          {r.store === 'app_store' ? 'App Store' : 'Google Play'}
        </span>
        <time dateTime={new Date(r.createdAt).toISOString()} className="ml-auto shrink-0">
          <span className="sr-only">{fullDate(r.createdAt)}</span>
          <span aria-hidden="true">{ago(r.createdAt)}</span>
        </time>
      </div>

      <div className="mt-3.5 flex items-center gap-3">
        <span
          role="img"
          aria-label={`${r.rating} out of 5 stars`}
          className="text-[15px] leading-none tracking-[2px]"
        >
          <span className="text-accent">{'★'.repeat(r.rating)}</span>
          <span className="text-fg/15">{'★'.repeat(5 - r.rating)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-fg-muted">
          <span aria-hidden="true" className={cn('size-1.5 rounded-full', STATUS[r.status].dot)} />
          {STATUS[r.status].label}
        </span>
      </div>
      {r.title && (
        <h3 className="mt-2.5 text-[15.5px] leading-6 font-semibold tracking-[-0.01em]">
          {r.title}
        </h3>
      )}
      <p className="mt-1 text-[13.5px] leading-[1.6] whitespace-pre-wrap text-fg/85 [overflow-wrap:anywhere]">
        {r.body}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border/70 pt-3">
        <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-fg-muted">
          {region && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="text-[15px] leading-none">
                {flagOf(region)}
              </span>
              {countryName(region)}
            </span>
          )}
          {r.author && <span>{r.author}</span>}
          {r.appVersion && <span>v{r.appVersion}</span>}
          {r.category && <span className="capitalize">{r.category}</span>}
        </p>
        <Button
          size="sm"
          variant={r.status === 'replied' || r.status === 'ignored' ? 'ghost' : 'secondary'}
          onClick={() => useUi.getState().openReview(r.id)}
        >
          {r.status === 'replied'
            ? 'View review'
            : r.status === 'drafted'
              ? 'Review reply draft'
              : 'Review & reply'}
        </Button>
      </div>
    </article>
  );
}
