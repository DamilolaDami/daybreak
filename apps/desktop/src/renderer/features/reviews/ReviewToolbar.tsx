import { useId } from 'react';
import { Button, IconButton, TextField, cn } from '@daybreak/ui';
import { ChevronIcon, GearIcon, RefreshIcon, SearchIcon } from '../../icons';
import { useSyncNow, useReviewActions } from '../../lib/ipc';
import { ago } from '../../lib/time';
import { useUi } from '../../lib/ui-store';

export type StatusFilter = 'all' | 'new' | 'drafted' | 'replied' | 'ignored';
export type RatingFilter = 'all' | 'low' | 'mid' | 'high';

export const RATING: Record<RatingFilter, { label: string; min?: number; max?: number }> = {
  all: { label: 'Any rating' },
  low: { label: '1–2 stars', min: 1, max: 2 },
  mid: { label: '3 stars', min: 3, max: 3 },
  high: { label: '4–5 stars', min: 4, max: 5 },
};

export function ReviewToolbar(props: {
  category: 'all' | 'bug' | 'request' | 'praise' | 'spam' | 'other';
  setCategory(category: 'all' | 'bug' | 'request' | 'praise' | 'spam' | 'other'): void;
  analyzing: boolean;
  status: StatusFilter;
  setStatus: (s: StatusFilter) => void;
  rating: RatingFilter;
  setRating: (r: RatingFilter) => void;
  store: 'all' | 'app_store' | 'google_play';
  setStore: (s: 'all' | 'app_store' | 'google_play') => void;
  showStore: boolean;
  search: string;
  setSearch: (s: string) => void;
  syncing: boolean;
  lastSync: number | null;
  appId: string | null;
}) {
  const syncNow = useSyncNow();
  const actions = useReviewActions();
  const categoryId = useId();
  const ratingId = useId();
  const storeId = useId();
  const select =
    'h-8 appearance-none rounded-lg border border-border bg-card pr-9 pl-2.5 text-[13px] text-fg outline-none hover:border-fg/25 focus-visible:ring-2 focus-visible:ring-ring/60';
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-border px-8 py-3">
      <div
        role="radiogroup"
        aria-label="Status"
        className="flex items-center gap-0.5 rounded-lg bg-fg/[0.05] p-0.5"
      >
        {(['all', 'new', 'drafted', 'replied', 'ignored'] as const).map((s) => (
          <Button
            key={s}
            role="radio"
            aria-checked={props.status === s}
            variant="ghost"
            size="sm"
            onClick={() => props.setStatus(s)}
            className={cn(
              'h-7 rounded-md px-3 capitalize',
              props.status === s ? 'card text-fg hover:bg-card' : 'text-fg-muted',
            )}
          >
            {s}
          </Button>
        ))}
      </div>

      <label htmlFor={ratingId} className="sr-only">
        Rating
      </label>
      <span className="relative inline-flex shrink-0">
        <select
          id={ratingId}
          className={select}
          value={props.rating}
          onChange={(e) => props.setRating(e.target.value as RatingFilter)}
        >
          {(Object.keys(RATING) as RatingFilter[]).map((r) => (
            <option key={r} value={r}>
              {RATING[r].label}
            </option>
          ))}
        </select>
        <SelectChevron />
      </span>

      {props.showStore && (
        <>
          <label htmlFor={storeId} className="sr-only">
            Store
          </label>
          <span className="relative inline-flex shrink-0">
            <select
              id={storeId}
              className={select}
              value={props.store}
              onChange={(e) => props.setStore(e.target.value as typeof props.store)}
            >
              <option value="all">Both stores</option>
              <option value="app_store">App Store</option>
              <option value="google_play">Google Play</option>
            </select>
            <SelectChevron />
          </span>
        </>
      )}

      <label htmlFor={categoryId} className="sr-only">
        Category
      </label>
      <span className="relative inline-flex shrink-0">
        <select
          id={categoryId}
          value={props.category}
          className={select}
          onChange={(e) => {
            const value = e.target.value;
            if (
              value === 'all' ||
              value === 'bug' ||
              value === 'request' ||
              value === 'praise' ||
              value === 'spam' ||
              value === 'other'
            )
              props.setCategory(value);
          }}
        >
          {['all', 'bug', 'request', 'praise', 'spam', 'other'].map((c) => (
            <option key={c} value={c}>
              {c === 'all' ? 'All categories' : c}
            </option>
          ))}
        </select>
        <SelectChevron />
      </span>
      <Button
        size="sm"
        loading={actions.analyze.isPending || props.analyzing}
        onClick={() => actions.analyze.mutate(props.appId ?? undefined)}
      >
        Analyze & translate
      </Button>
      <IconButton
        label="Review preferences"
        size="sm"
        onClick={() => useUi.getState().openReviewPreferences()}
      >
        <GearIcon />
      </IconButton>
      {actions.analyze.isError && (
        <p role="alert" className="text-xs text-danger">
          Could not queue analysis. Try again.
        </p>
      )}
      <TextField
        className="w-56 [&_input]:h-8"
        label="Search reviews"
        placeholder="Search text or author"
        value={props.search}
        onChange={(e) => props.setSearch(e.target.value)}
        trailing={
          <span className="text-fg-muted [&>svg]:size-3.5">
            <SearchIcon />
          </span>
        }
        hideLabel
      />

      <div className="ml-auto flex items-center gap-2 text-[12.5px] text-fg-muted">
        <span aria-live="polite">
          {props.syncing
            ? 'Syncing…'
            : props.lastSync
              ? `Synced ${ago(props.lastSync)}`
              : 'Not synced yet'}
        </span>
        <IconButton
          label="Sync now"
          hint="Fetch the latest reviews from the stores"
          shortcut="⌘R"
          tipSide="bottom"
          tipAlign="end"
          onClick={() => syncNow.mutate(props.appId ?? undefined)}
          {...(props.syncing ? { disabledReason: 'A sync is already running' } : {})}
        >
          <span
            className={cn(
              'inline-flex',
              props.syncing && 'animate-spin motion-reduce:animate-none',
            )}
          >
            <RefreshIcon />
          </span>
        </IconButton>
      </div>
    </div>
  );
}

/** Native selects lose their arrow with appearance-none; this one sits clear of the edge. */
function SelectChevron() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-fg-muted [&>svg]:size-3.5"
    >
      <ChevronIcon />
    </span>
  );
}
