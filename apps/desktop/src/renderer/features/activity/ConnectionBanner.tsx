import { Button, cn } from '@daybreak/ui';
import { useApps } from '../../lib/ipc';
import { useActivity, useActivityAction } from '../../lib/activity';
import { useUi } from '../../lib/ui-store';
import { fixFor, problemText, SOURCE_LABEL, type Connection } from './connection-fix';

/** Runs the one action that fixes a connection: Store keys, or a fresh check. */
export function useRunFix() {
  const openSettings = useUi((s) => s.openSettings);
  const action = useActivityAction();
  return {
    pending: action.isPending,
    run: (c: Connection) => {
      const fix = fixFor(c);
      if (fix.kind === 'keys') openSettings('keys');
      else if (c.source !== 'store') action.mutate({ source: c.source, scopeId: c.scopeId });
    },
  };
}

/**
 * A broken sync shows up on the page whose data it feeds, as a notice banner
 * (AGENTS.md §5.4): icon, one sentence, the action that fixes it. Unfinished
 * setup isn't repeated here; each page already has its own setup state.
 */
export function ConnectionBanner({
  sources,
  appId,
  inline = false,
}: {
  sources: Connection['source'][];
  /** Only this app's connections; all apps when omitted. */
  appId?: string;
  /** A rounded notice inside a padded page, rather than a full-width bar. */
  inline?: boolean;
}) {
  const snapshot = useActivity().data;
  const apps = useApps().data ?? [];
  const fix = useRunFix();
  const broken = (snapshot?.data?.connections ?? []).filter(
    (c) => c.status === 'error' && sources.includes(c.source) && (!appId || c.appId === appId),
  );
  if (broken.length === 0) return null;
  const shown = broken.slice(0, 2);
  const row = inline
    ? 'rounded-xl border border-danger/25 bg-danger/[0.06] px-4'
    : 'border-b border-danger/20 bg-danger/[0.06] px-8';
  const name = (c: Connection) =>
    apps.find((a) => a.id === c.appId)?.name ?? SOURCE_LABEL[c.source];
  return (
    <div role="status" className={cn('flex flex-col', inline && 'gap-2')}>
      {shown.map((c) => {
        const f = fixFor(c);
        return (
          <div
            key={c.id}
            className={cn('flex flex-wrap items-center gap-3 py-2.5 text-[13px]', row)}
          >
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-danger" />
            <p className="min-w-0 flex-1">
              <span className="font-medium">
                {name(c)} · {SOURCE_LABEL[c.source]}
              </span>
              <span className="text-fg-muted"> {problemText(c)}</span>
            </p>
            <Button
              size="sm"
              variant="secondary"
              tooltip={f.hint}
              {...(f.kind === 'check' && fix.pending ? { 'aria-busy': true } : {})}
              onClick={() => fix.run(c)}
            >
              {f.label}
            </Button>
          </div>
        );
      })}
      {broken.length > shown.length && (
        <p className={cn('py-2 text-[12.5px] text-fg-muted', inline ? 'px-1' : row)}>
          And {broken.length - shown.length} more. Open the sync status in the sidebar to see them
          all.
        </p>
      )}
    </div>
  );
}
