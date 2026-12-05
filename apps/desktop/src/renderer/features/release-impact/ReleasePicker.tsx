import { useId } from 'react';
import { Button, TextField, cn } from '@daybreak/ui';
import type { ReleaseCandidate, ReleaseImpactInput, SalesStore } from '@daybreak/contracts';
import { Select } from '../settings/parts';
import { shortDate } from './format';

export const CHANGES: { id: ReleaseImpactInput['changes'][number]; label: string }[] = [
  { id: 'pricing', label: 'Pricing' },
  { id: 'screenshots', label: 'Screenshots' },
  { id: 'listing', label: 'Listing copy' },
  { id: 'advertising', label: 'Advertising' },
  { id: 'paywall', label: 'Paywall' },
];
/** Select value for typing a date instead of picking a version. */
const DATE = '__date';
const WINDOWS: ReleaseImpactInput['windowDays'][] = [7, 14, 28];

export interface PickerState {
  /** A version from reviews, or null for a date the user types. */
  version: string | null;
  releasedOn: string;
  customVersion: string;
  windowDays: ReleaseImpactInput['windowDays'];
  changes: ReleaseImpactInput['changes'];
  store: SalesStore;
}

/**
 * Pick the release by version (dates come from the first synced review on it)
 * or by a date the user knows. Comparison runs as soon as a choice is made.
 */
export function ReleasePicker({
  state,
  onChange,
  candidates,
  stores,
  dateError,
  today,
}: {
  state: PickerState;
  onChange(next: PickerState): void;
  candidates: ReleaseCandidate[];
  stores: { value: SalesStore; label: string }[];
  dateError: string | null;
  today: string;
}) {
  const releaseId = useId();
  const custom = state.version === null;
  const set = (patch: Partial<PickerState>) => onChange({ ...state, ...patch });
  return (
    <section aria-label="Release impact analysis" className="card flex flex-col gap-5 p-5">
      <div role="group" aria-labelledby={releaseId}>
        <h3 id={releaseId} className="text-[13px] font-semibold">
          Which release?
        </h3>
        {candidates.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
            <Select<string>
              label="Release version"
              value={state.version ?? DATE}
              options={[
                ...candidates.map((c) => ({
                  value: c.version,
                  label: `Version ${c.version} · ${c.source === 'reports' ? 'released' : 'first review'} ${shortDate(c.firstSeen, true)}`,
                })),
                { value: DATE, label: 'Another date…' },
              ]}
              onChange={(value) => {
                const c = candidates.find((x) => x.version === value);
                set(c ? { version: c.version, releasedOn: c.firstSeen } : { version: null });
              }}
            />
            <p className="text-xs text-fg-muted">
              {candidates[0]?.source === 'reports'
                ? 'Release days come from your daily sales reports: the first day each version had downloads or updates.'
                : 'Dates are each version’s first synced review, so they may be a little late.'}
            </p>
          </div>
        )}
        {custom && (
          <div
            className={cn(
              'grid grid-cols-1 gap-4 @xl:grid-cols-2',
              candidates.length > 0 ? 'mt-4' : 'mt-3',
            )}
          >
            <TextField
              label="Release date"
              type="date"
              required
              max={today}
              value={state.releasedOn}
              hint="The day users could get it, not the upload date"
              onChange={(e) => set({ releasedOn: e.target.value })}
              error={dateError}
            />
            <TextField
              label="Version (optional)"
              placeholder="For example, 2.1.0"
              maxLength={64}
              value={state.customVersion}
              onChange={(e) => set({ customVersion: e.target.value })}
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border pt-4">
        <div role="group" aria-label="Days before and after" className="flex items-center gap-2">
          <span aria-hidden="true" className="text-[13px] text-fg-muted">
            Compare
          </span>
          <div className="segmented">
            {WINDOWS.map((d) => (
              <Button
                key={d}
                variant="ghost"
                size="sm"
                aria-pressed={state.windowDays === d}
                onClick={() => set({ windowDays: d })}
              >
                {d} days
              </Button>
            ))}
          </div>
          <span className="text-[13px] text-fg-muted">each side</span>
        </div>
        {stores.length > 1 && (
          <label className="flex items-center gap-2 text-[13px] text-fg-muted">
            Store
            <Select<SalesStore>
              label="Release store"
              value={state.store}
              options={stores}
              onChange={(store) => set({ store })}
            />
          </label>
        )}
      </div>

      <details className="release-context group">
        <summary className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md text-[13px] font-medium">
          <span
            aria-hidden="true"
            className="text-fg-muted transition-transform group-open:rotate-90"
          >
            ›
          </span>
          Anything else change around then?
          {state.changes.length > 0 && (
            <span className="text-fg-muted tabular-nums">{state.changes.length} noted</span>
          )}
        </summary>
        <fieldset className="mt-2 pl-5">
          <legend className="sr-only">Other changes around this release</legend>
          <p className="text-xs text-fg-muted">
            Your notes become things to check, never verified causes.
          </p>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            {CHANGES.map((change) => (
              <label
                key={change.id}
                className="flex min-h-8 cursor-pointer items-center gap-2 text-[13px]"
              >
                <input
                  className="size-4 accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  type="checkbox"
                  checked={state.changes.includes(change.id)}
                  onChange={(e) =>
                    set({
                      changes: e.target.checked
                        ? [...state.changes, change.id]
                        : state.changes.filter((id) => id !== change.id),
                    })
                  }
                />
                {change.label}
              </label>
            ))}
          </div>
        </fieldset>
      </details>
    </section>
  );
}
