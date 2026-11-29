import { useMemo, useState } from 'react';
import { Button } from '@daybreak/ui';
import { ReleaseImpactInputSchema, type App, type SalesStore } from '@daybreak/contracts';
import { AppErrorClient, useReleaseCandidates, useReleaseImpact } from '../../lib/ipc';
import { ReleaseImpactReport } from './ReleaseImpactReport';
import { ReleasePicker, type PickerState } from './ReleasePicker';

/**
 * Pick a release, see what moved. The comparison runs as soon as there is a
 * valid release date; nothing here changes the store.
 */
export function ReleaseImpactTab({ app }: { app: App }) {
  const initialStore: SalesStore = app.ascAppId || !app.packageName ? 'app_store' : 'google_play';
  const [picked, setPicked] = useState<PickerState | null>(null);
  const candidates = useReleaseCandidates({ appId: app.id, store: picked?.store ?? initialStore });
  const list = useMemo(() => candidates.data ?? [], [candidates.data]);
  const today = new Date().toISOString().slice(0, 10);
  // Until the user picks, the newest version is preselected.
  const state = useMemo<PickerState>(
    () =>
      picked ?? {
        version: list[0]?.version ?? null,
        releasedOn: list[0]?.firstSeen ?? '',
        customVersion: '',
        windowDays: 7,
        changes: [],
        store: initialStore,
      },
    [picked, list, initialStore],
  );
  const future = state.releasedOn !== '' && state.releasedOn > today;
  const request = useMemo(() => {
    if (!state.releasedOn || future) return null;
    const version = state.version ?? state.customVersion.trim();
    const parsed = ReleaseImpactInputSchema.safeParse({
      appId: app.id,
      store: state.store,
      releasedOn: state.releasedOn,
      ...(version ? { version } : {}),
      windowDays: state.windowDays,
      changes: state.changes,
    });
    return parsed.success ? parsed.data : null;
  }, [app.id, state, future]);
  const query = useReleaseImpact(request);
  const stores: { value: SalesStore; label: string }[] = [
    ...(app.ascAppId ? [{ value: 'app_store' as const, label: 'App Store' }] : []),
    ...(app.packageName ? [{ value: 'google_play' as const, label: 'Google Play' }] : []),
  ];

  return (
    <div className="@container w-full">
      <div className="flex w-full max-w-[1080px] flex-col gap-5 px-8 pt-7 pb-14">
        <header>
          <h2 className="text-[20px] font-bold tracking-[-0.02em]">Release impact</h2>
          <p className="mt-1 max-w-[64ch] text-[13px] leading-5 text-fg-muted">
            What moved after a release: equal periods on each side, from saved daily reports and
            synced reviews. It shows what changed, not why.
          </p>
        </header>
        <ReleasePicker
          state={state}
          onChange={(next) =>
            setPicked(
              next.store !== state.store ? { ...next, version: null, releasedOn: '' } : next,
            )
          }
          candidates={candidates.isPending ? [] : list}
          stores={stores}
          today={today}
          dateError={future ? 'Choose a date on or before today' : null}
        />
        {!request && !candidates.isPending && (
          <p className="px-1 text-[13px] leading-6 text-fg-muted">
            {list.length === 0
              ? 'No versions show up in synced reviews yet. Enter the day a release reached users to compare around it.'
              : 'Pick a release to compare.'}
          </p>
        )}
        {request && query.isPending && (
          <div
            role="status"
            aria-label="Comparing saved reports and reviews"
            className="flex flex-col gap-4"
          >
            <div className="skeleton h-[210px] rounded-xl" />
            <div className="skeleton h-[230px] rounded-xl" />
          </div>
        )}
        {request && query.isError && (
          <div role="alert" className="card flex items-center justify-between gap-3 p-5">
            <p className="text-sm text-danger">
              {query.error instanceof AppErrorClient
                ? query.error.message
                : 'Couldn’t analyze this release. Try again.'}
            </p>
            <Button tooltip="Run this comparison again" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </div>
        )}
        {request && query.data && !query.isError && <ReleaseImpactReport report={query.data} />}
      </div>
    </div>
  );
}
