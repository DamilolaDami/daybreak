import type { AppliedChange } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { UndoIcon } from '../../icons';
import { useRevertPlan } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';

const KIND: Record<string, string> = {
  listing: 'Listing',
  release: 'Release',
  build: 'Build',
  'store-setup': 'Subscriptions',
};

const when = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

/**
 * The store changes marked on the chart, newest first. Listing edits can be
 * undone: that drafts a plan putting the old text back, which the user
 * approves like any other (nothing is written from here).
 */
export function ChangesList({ changes }: { changes: AppliedChange[] }) {
  const revert = useRevertPlan();
  const openPlan = useUi((s) => s.openPlan);
  if (changes.length === 0) return null;
  return (
    <section aria-labelledby="your-changes" className="mt-5 border-t border-border pt-4">
      <h4 id="your-changes" className="text-[12.5px] font-semibold text-fg-muted">
        Your changes in this period
      </h4>
      <ul className="mt-2 divide-y divide-border">
        {changes.map((c) => (
          <li key={c.planId} className="flex items-center gap-3 py-2 text-[13px]">
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />
            <span className="w-[110px] shrink-0 text-fg-muted tabular-nums">{when(c.at)}</span>
            <span className="min-w-0 flex-1 truncate">
              {c.title}
              <span className="text-fg-muted"> · {KIND[c.kind] ?? 'Store'}</span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={() => openPlan(c.planId)}
            >
              View
            </Button>
            {c.undoable && (
              <Button
                variant="secondary"
                size="sm"
                className="h-7 px-2"
                loading={revert.isPending && revert.variables === c.planId}
                tooltip="Draft a plan that puts the old text back. Nothing changes until you approve it"
                onClick={() => revert.mutate(c.planId, { onSuccess: (p) => openPlan(p.id) })}
              >
                <span aria-hidden="true" className="[&>svg]:size-3.5">
                  <UndoIcon />
                </span>
                Undo
              </Button>
            )}
          </li>
        ))}
      </ul>
      {revert.isError && (
        <p role="alert" className="mt-2 text-[12.5px] text-danger">
          {revert.error.message}
        </p>
      )}
    </section>
  );
}
