import { useState } from 'react';
import type { App, Listing } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { useReviews, useReviewStats } from '../../lib/ipc';
import { ago } from '../../lib/time';
import { useUi } from '../../lib/ui-store';
import { cachedImage } from '../../lib/images';
import { Segmented } from './Segmented';

/** Screenshots, with a switcher when the app has more than one device. */
export function Preview({
  sets,
  onManage,
}: {
  sets: Listing['screenshots'];
  /** Opens the screenshot manager; absent when the app can't be edited from here. */
  onManage?: () => void;
}) {
  const [i, setI] = useState(0);
  const set = sets[Math.min(i, sets.length - 1)];
  const manage = onManage && (
    <Button variant="secondary" size="sm" onClick={onManage}>
      Manage screenshots
    </Button>
  );
  if (!set)
    return manage ? (
      <section className="card mb-4 flex items-center gap-3 px-4 py-4">
        <h2 className="text-[17px] font-bold tracking-[-0.01em]">Preview</h2>
        <span className="flex-1 text-[13px] text-fg-muted">No screenshots yet.</span>
        {manage}
      </section>
    ) : null;
  const tall = set.urls[0] ? set.urls[0].height >= set.urls[0].width : true;
  return (
    <section className="card mb-4 px-4 py-4">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-[17px] font-bold tracking-[-0.01em]">Preview</h2>
        {sets.length > 1 ? (
          <Segmented
            label="Device"
            value={String(Math.min(i, sets.length - 1))}
            onChange={(v) => setI(Number(v))}
            options={sets.map((s, n) => ({ id: String(n), label: s.label }))}
          />
        ) : (
          <span className="text-[13px] text-fg-muted">{set.label}</span>
        )}
        <span className="ml-auto text-[12.5px] text-fg-muted">
          {set.urls.length} screenshot{set.urls.length === 1 ? '' : 's'}
        </span>
        {manage}
      </div>
      <div className="flex snap-x gap-3 overflow-x-auto rounded-[20px] pb-2">
        {set.urls.map((s, n) => (
          <img
            key={s.url}
            src={cachedImage(s.url)}
            alt={`${set.label} screenshot ${n + 1}`}
            loading="lazy"
            width={s.width}
            height={s.height}
            className={cn(
              'w-auto shrink-0 snap-start border border-black/[0.06] bg-fg/[0.04] object-cover',
              tall ? 'h-[400px] rounded-[20px]' : 'h-[260px] rounded-[14px]',
            )}
          />
        ))}
      </div>
    </section>
  );
}

export function Stars({ rating }: { rating: number }) {
  const full = Math.round(rating);
  return (
    <span
      role="img"
      aria-label={`${rating.toFixed(1)} out of 5`}
      className="text-[12px] tracking-[1px]"
    >
      <span className="text-fg/70">{'★'.repeat(full)}</span>
      <span className="text-fg/15">{'★'.repeat(5 - full)}</span>
    </span>
  );
}

export function Expandable({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 420 || text.split('\n').length > 6;
  return (
    <div>
      <p
        className={cn(
          'text-[14px] leading-[1.65] whitespace-pre-line text-fg/90',
          !open && long && 'line-clamp-6',
        )}
      >
        {text}
      </p>
      {long && (
        <Button
          size="sm"
          variant="ghost"
          className="mt-1 -ml-2 text-accent hover:text-accent"
          onClick={() => setOpen((o) => !o)}
        >
          {open ? 'Less' : 'More'}
        </Button>
      )}
    </div>
  );
}

/** Ratings & Reviews, the way the store shows them. */
export function Ratings({ app }: { app: App }) {
  const stats = useReviewStats(app.id).data;
  const reviews = useReviews({ appId: app.id });
  const latest = reviews.data?.pages[0]?.items.slice(0, 8) ?? [];
  const setAppTab = useUi((s) => s.setAppTab);
  const max = Math.max(1, ...(stats?.histogram ?? [1]));
  return (
    <section className="card mb-4 px-4 py-4">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-[17px] font-bold tracking-[-0.01em]">Ratings & Reviews</h2>
        <Button
          size="sm"
          variant="ghost"
          className="text-accent hover:text-accent"
          onClick={() => setAppTab('reviews')}
        >
          See all
        </Button>
      </div>
      {stats && stats.count > 0 ? (
        <div className="flex items-end gap-8">
          <div className="flex flex-col items-center">
            <span className="text-[56px] leading-none font-bold tracking-[-0.03em] text-fg/80 tabular-nums">
              {stats.average?.toFixed(1)}
            </span>
            <span className="mt-1 text-[13px] font-semibold text-fg-muted">out of 5</span>
          </div>
          <div className="flex max-w-[360px] flex-1 flex-col gap-1">
            {[5, 4, 3, 2, 1].map((star) => (
              <div key={star} className="flex items-center gap-2">
                <span
                  className="w-14 text-right text-[10px] tracking-[1px] text-fg-muted"
                  aria-hidden="true"
                >
                  {'★'.repeat(star)}
                </span>
                <span className="sr-only">
                  {star} stars: {stats.histogram[star - 1]}
                </span>
                <span className="h-1 flex-1 overflow-hidden rounded-full bg-fg/[0.08]">
                  <span
                    className="block h-full rounded-full bg-fg/50"
                    style={{ width: `${((stats.histogram[star - 1] ?? 0) / max) * 100}%` }}
                  />
                </span>
              </div>
            ))}
            <span className="mt-1 text-right text-[12.5px] text-fg-muted">
              {stats.count} Ratings
            </span>
          </div>
        </div>
      ) : (
        <p className="text-[13.5px] text-fg-muted">No reviews synced yet.</p>
      )}
      {latest.length > 0 && (
        <ul className="mt-6 flex snap-x gap-4 overflow-x-auto rounded-2xl pb-2">
          {latest.map((r) => (
            <li
              key={r.id}
              className="w-[340px] shrink-0 snap-start rounded-2xl bg-surface-2/70 p-4"
            >
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate text-[14px] font-semibold">
                  {r.title ?? r.body.slice(0, 40)}
                </p>
                <span className="shrink-0 text-[12px] text-fg-muted">{ago(r.createdAt)}</span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2 text-[12px] text-fg-muted">
                <span
                  role="img"
                  aria-label={`${r.rating} out of 5 stars`}
                  className="tracking-[1px] text-accent"
                >
                  {'★'.repeat(r.rating)}
                  <span className="text-fg/15">{'★'.repeat(5 - r.rating)}</span>
                </span>
                <span className="truncate">{r.author}</span>
              </div>
              <p className="mt-2 line-clamp-4 text-[13.5px] leading-[1.55] text-fg/85">{r.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
