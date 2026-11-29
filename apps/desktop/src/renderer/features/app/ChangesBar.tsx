import { useState } from 'react';
import type { App, ListingField } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { AppErrorClient, call } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';

type Staged = Partial<Record<ListingField, string>>;

/** Staged edits, turned into a plan you review and approve. */
export function ChangesBar({
  app,
  which,
  versionString,
  staged,
  onClear,
}: {
  app: App;
  which: 'next' | 'live';
  versionString: string;
  staged: Staged;
  onClear: () => void;
}) {
  const openPlan = useUi((s) => s.openPlan);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Object.keys(staged).length;
  if (n === 0) return null;
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const plan = await call('listing.propose', {
        appId: app.id,
        version: which,
        changes: staged,
      });
      onClear();
      openPlan(plan.id);
    } catch (e) {
      setError(e instanceof AppErrorClient ? e.message : 'Could not draft the plan.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pointer-events-none sticky bottom-5 z-20 mt-6 flex justify-center">
      <div
        role="region"
        aria-label="Unsaved listing changes"
        className="card pointer-events-auto flex w-full max-w-[640px] items-center gap-4 px-5 py-3.5 shadow-xl"
      >
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />
        <div className="min-w-0 flex-1 text-[13.5px]">
          <p className="font-medium">
            {n} change{n === 1 ? '' : 's'} to{' '}
            {which === 'next' ? `version ${versionString}` : 'the live listing'}
          </p>
          {error ? (
            <p role="alert" className="text-[12.5px] text-danger">
              {error}
            </p>
          ) : (
            <p className="text-[12.5px] text-fg-muted">
              Nothing changes in App Store Connect until you approve the plan.
            </p>
          )}
        </div>
        <Button variant="ghost" onClick={onClear}>
          Discard
        </Button>
        <Button variant="primary" loading={busy} onClick={() => void submit()}>
          Review changes
        </Button>
      </div>
    </div>
  );
}
