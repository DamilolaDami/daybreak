import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SyncState } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { InboxIcon } from '../../icons';
import { useApps, useReviews, useSyncNow, useSyncState, type ReviewFilters } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { ConnectionBanner } from '../activity/ConnectionBanner';
import { ReviewList } from './ReviewList';
import { ReviewToolbar, RATING, type StatusFilter, type RatingFilter } from './ReviewToolbar';
import { useReviewProcessing } from '../../lib/ipc';

/** Reviews for one app, or every app when `appId` is null. */
export function ReviewInbox({ appId }: { appId: string | null }) {
  const appsQuery = useApps();
  const apps = useMemo(() => appsQuery.data ?? [], [appsQuery.data]);
  const appById = useMemo(() => new Map(apps.map((a) => [a.id, a])), [apps]);
  const app = appId ? (appById.get(appId) ?? null) : null;
  const scope = app ? [app] : apps;
  const linked = scope.filter(
    (a) => (a.ascCredentialId && a.ascAppId) || (a.playCredentialId && a.packageName),
  );
  const hasBothStores = linked.some((a) => a.ascAppId) && linked.some((a) => a.packageName);

  const [category, setCategory] = useState<'all' | 'bug' | 'request' | 'praise' | 'spam' | 'other'>(
    'all',
  );
  const processing = useReviewProcessing();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [rating, setRating] = useState<RatingFilter>('all');
  const [store, setStore] = useState<'all' | 'app_store' | 'google_play'>('all');
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search.trim(), 250);

  const filters: ReviewFilters = {
    ...(appId ? { appId } : {}),
    ...(category !== 'all' ? { category } : {}),
    ...(status !== 'all' ? { status } : {}),
    ...(store !== 'all' ? { store } : {}),
    ...(RATING[rating].min ? { minRating: RATING[rating].min } : {}),
    ...(RATING[rating].max ? { maxRating: RATING[rating].max } : {}),
    ...(debounced ? { search: debounced } : {}),
  };
  const filtered =
    category !== 'all' ||
    status !== 'all' ||
    rating !== 'all' ||
    store !== 'all' ||
    debounced !== '';
  const reviews = useReviews(filters);
  const items = useMemo(() => reviews.data?.pages.flatMap((p) => p.items) ?? [], [reviews.data]);

  const sync = useSyncState().data?.filter((s) => scope.some((a) => a.id === s.appId)) ?? [];
  const syncing = sync.some((s) => s.syncing);
  const lastSync = Math.max(0, ...sync.map((s) => s.lastSyncAt ?? 0)) || null;
  const errors = sync.flatMap((s) =>
    s.errors.map((e) => ({ ...e, app: appById.get(s.appId)?.name ?? '' })),
  );

  if (linked.length === 0) return <NotLinked hasApps={scope.length > 0} />;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ConnectionBanner sources={['reviews']} />
      <ReviewToolbar
        category={category}
        setCategory={setCategory}
        analyzing={processing.data?.running ?? false}
        status={status}
        setStatus={setStatus}
        rating={rating}
        setRating={setRating}
        store={store}
        setStore={setStore}
        showStore={hasBothStores}
        search={search}
        setSearch={setSearch}
        syncing={syncing}
        lastSync={lastSync}
        appId={appId}
      />
      {processing.data?.error && (
        <p role="alert" className="border-b border-border px-8 py-3 text-sm text-danger">
          {processing.data.error}
        </p>
      )}
      {errors.length > 0 && <SyncErrors errors={errors} appId={appId} />}
      {reviews.isError ? (
        <Empty
          title="Could not load reviews"
          body="Something went wrong reading the local database."
        >
          <Button size="sm" onClick={() => void reviews.refetch()}>
            Try again
          </Button>
        </Empty>
      ) : reviews.isPending ? (
        <Empty title="Loading reviews…" />
      ) : items.length === 0 ? (
        filtered ? (
          <Empty title="No reviews match" body="Try a different filter or search.">
            <Button
              size="sm"
              onClick={() => {
                setStatus('all');
                setCategory('all');
                setRating('all');
                setStore('all');
                setSearch('');
              }}
            >
              Clear filters
            </Button>
          </Empty>
        ) : syncing || !lastSync ? (
          <Empty
            title="Fetching your reviews…"
            body="The first sync can take a minute for apps with many reviews."
          />
        ) : (
          <Empty
            title="No reviews yet"
            body="Daybreak checks every hour. New reviews will show up here and in your morning brief."
          />
        )
      ) : (
        <ReviewList
          items={items}
          showApp={!appId}
          appById={appById}
          hasMore={Boolean(reviews.hasNextPage)}
          loadingMore={reviews.isFetchingNextPage}
          loadMore={() => void reviews.fetchNextPage()}
        />
      )}
    </div>
  );
}

/** Banner row (no chips): what failed, in plain words, with a retry. */
function SyncErrors({
  errors,
  appId,
}: {
  errors: (SyncState['errors'][number] & { app: string })[];
  appId: string | null;
}) {
  const syncNow = useSyncNow();
  const openAddApp = useUi((s) => s.openAddApp);
  const auth = errors.some(
    (e) => e.code === 'AUTH_EXPIRED' || e.code === 'FORBIDDEN' || e.code === 'NOT_FOUND',
  );
  return (
    <div
      role="alert"
      className="flex items-start gap-3 border-b border-border bg-danger/[0.06] px-8 py-3"
    >
      <span aria-hidden="true" className="mt-1 size-2 shrink-0 rounded-full bg-danger" />
      <div className="min-w-0 flex-1 text-[13px] leading-5">
        <p className="font-medium">The last sync didn’t finish</p>
        <ul className="mt-0.5 text-fg-muted">
          {errors.map((e, i) => (
            <li key={i}>
              {e.app ? `${e.app} · ` : ''}
              {e.store === 'app_store' ? 'App Store' : 'Google Play'}: {e.message}
            </li>
          ))}
        </ul>
      </div>
      {auth && (
        <Button size="sm" variant="secondary" onClick={() => openAddApp()}>
          Update keys
        </Button>
      )}
      <Button size="sm" onClick={() => syncNow.mutate(appId ?? undefined)}>
        Try again
      </Button>
    </div>
  );
}

function NotLinked({ hasApps }: { hasApps: boolean }) {
  const openAddApp = useUi((s) => s.openAddApp);
  return (
    <Empty
      icon
      title={hasApps ? 'This app isn’t connected to a store' : 'Your review inbox'}
      body={
        hasApps
          ? 'Connect App Store Connect or Google Play to start syncing reviews.'
          : 'Add an app and every App Store and Google Play review lands here, synced every hour.'
      }
    >
      <Button variant="primary" onClick={() => openAddApp()}>
        {hasApps ? 'Connect a store' : 'Add your first app'}
      </Button>
    </Empty>
  );
}

function Empty({
  title,
  body,
  icon,
  children,
}: {
  title: string;
  body?: string;
  icon?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="flex max-w-sm flex-col items-center text-center">
        {icon && (
          <span
            aria-hidden="true"
            className="mb-4 flex size-11 items-center justify-center rounded-xl bg-accent/12 text-accent [&>svg]:size-5"
          >
            <InboxIcon />
          </span>
        )}
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {body && <p className="mt-1 text-[13px] leading-5 text-fg-muted">{body}</p>}
        {children && <div className="mt-4">{children}</div>}
      </div>
    </div>
  );
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
