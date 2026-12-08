import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ActivityData, App } from '@daybreak/contracts';
import { Button, IconButton, cn } from '@daybreak/ui';
import { AppIcon } from '../features/app/AppPage';
import { useRunFix } from '../features/activity/ConnectionBanner';
import {
  fixFor,
  needsYou,
  problemHeadline,
  problemText,
  SOURCE_LABEL,
  type Connection,
} from '../features/activity/connection-fix';
import { CloseIcon, RefreshIcon } from '../icons';
import { useActivity, useActivityAction } from '../lib/activity';
import { useApps, useListing, useSyncNow, useSyncState } from '../lib/ipc';
import { ago } from '../lib/time';
import { useUi } from '../lib/ui-store';

/**
 * The bottom row of the sidebar's status card: how fresh everything is, and
 * the way into sync status. It replaces a separate Activity page: problems
 * turn the dot red, and the popover shows what's wrong and the fix for each.
 */
export function SyncStatus({ tinted }: { tinted: boolean }) {
  const state = useSyncState().data ?? [];
  const sync = useSyncNow();
  const snapshot = useActivity().data;
  const connections = snapshot?.data?.connections ?? [];
  const problems = connections.filter(needsYou);
  const errors = problems.filter((c) => c.status === 'error').length;
  const workerDown = snapshot !== undefined && snapshot.worker !== 'ready';
  const syncing = sync.isPending || state.some((x) => x.syncing);
  const last = Math.max(0, ...state.map((x) => x.lastSyncAt ?? 0));
  // Where the panel sits: measured when it opens, just above the status card.
  const [open, setOpen] = useState<{ left: number; bottom: number } | null>(null);
  const panelId = useId();
  const trigger = useRef<HTMLDivElement>(null);
  const apps = useApps().data ?? [];
  if (state.length === 0 && connections.length === 0 && !workerDown) return null;

  const text = workerDown
    ? 'Background sync stopped'
    : problems.length > 0
      ? problemHeadline(problems, (id) => apps.find((a) => a.id === id)?.name ?? null)
      : syncing
        ? 'Syncing…'
        : last
          ? `Synced ${ago(last)}`
          : 'Not synced yet';
  const dot =
    workerDown || errors > 0
      ? 'bg-danger'
      : problems.length > 0
        ? 'bg-accent'
        : syncing
          ? 'bg-accent animate-pulse motion-reduce:animate-none'
          : 'bg-success';

  return (
    <div
      ref={trigger}
      className={cn(
        'flex items-center gap-1 border-t py-1 pr-1 pl-2',
        tinted ? 'border-fg/[0.05] bg-card/40' : 'border-fg/[0.06]',
      )}
    >
      <Button
        variant="ghost"
        size="sm"
        aria-haspopup="dialog"
        aria-expanded={open !== null}
        aria-controls={open ? panelId : undefined}
        tooltip="Sync status for every app"
        onClick={() => {
          const r = trigger.current?.getBoundingClientRect();
          setOpen(open || !r ? null : { left: r.left, bottom: window.innerHeight - r.top + 8 });
        }}
        className={cn(
          'min-w-0 flex-1 justify-start gap-2 px-2 text-[11.5px] font-normal',
          errors > 0 || workerDown ? 'text-danger' : 'text-fg/55',
        )}
      >
        <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', dot)} />
        <span aria-live="polite" className="truncate">
          {text}
        </span>
      </Button>
      <IconButton
        label="Fetch new reviews now"
        shortcut="⌘R"
        size="sm"
        tipAlign="end"
        onClick={() => sync.mutate(undefined)}
        {...(syncing ? { 'aria-busy': true } : {})}
      >
        <RefreshIcon />
      </IconButton>
      {/* Portaled: the sidebar's glass creates a containing block that would clip it. */}
      {open &&
        createPortal(
          <SyncPanel
            id={panelId}
            place={open}
            anchor={trigger}
            connections={connections}
            running={(snapshot?.data?.jobs ?? []).filter((j) => j.status === 'running')}
            workerDown={workerDown}
            onClose={() => setOpen(null)}
          />,
          document.body,
        )}
    </div>
  );
}

type Job = ActivityData['jobs'][number];

function SyncPanel({
  id,
  place,
  anchor,
  connections,
  running,
  workerDown,
  onClose,
}: {
  id: string;
  place: { left: number; bottom: number };
  anchor: React.RefObject<HTMLDivElement | null>;
  connections: Connection[];
  running: Job[];
  workerDown: boolean;
  onClose(): void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const apps = useApps().data ?? [];
  const fix = useRunFix();
  const check = useActivityAction();
  const go = useUi((s) => s.go);
  const problems = connections.filter(needsYou);
  const appName = (c: Connection) => apps.find((a) => a.id === c.appId)?.name ?? null;

  // Focus moves into the panel so keyboard users land in it.
  useEffect(() => panel.current?.focus(), []);
  // Escape and a click outside close it, and focus goes back to the trigger.
  useEffect(() => {
    const close = () => {
      onClose();
      anchor.current?.querySelector<HTMLElement>('[aria-haspopup]')?.focus();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const onDown = (e: PointerEvent) => {
      const t = e.target;
      if (t instanceof Node && !panel.current?.contains(t) && !anchor.current?.contains(t))
        onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [anchor, onClose]);

  const perApp = apps
    .map((app) => ({ app, list: connections.filter((c) => c.appId === app.id) }))
    .filter((x) => x.list.length > 0);

  return (
    <div
      ref={panel}
      id={id}
      role="dialog"
      aria-label="Sync status"
      tabIndex={-1}
      style={{ left: place.left, bottom: place.bottom }}
      className="fixed z-50 flex max-h-[min(560px,calc(100vh-96px))] w-[340px] flex-col overflow-hidden rounded-2xl border border-card-border bg-bg text-fg shadow-2xl outline-none"
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <h2 className="flex-1 text-[13.5px] font-semibold">Sync status</h2>
        <IconButton label="Close sync status" size="sm" tipAlign="end" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>
      <div className="relative min-h-0 flex-1 overflow-y-auto px-4 py-3 text-[12.5px]">
        {workerDown && (
          <p className="mb-3 flex gap-2 text-danger">
            <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-danger" />
            Background sync isn’t running. Quit and reopen Daybreak to start it again.
          </p>
        )}
        {problems.length > 0 && (
          <Section title="Needs you">
            {problems.map((c) => {
              const f = fixFor(c);
              return (
                <li key={c.id} className="flex items-start gap-2 py-2">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-1.5 size-1.5 shrink-0 rounded-full',
                      c.status === 'error' ? 'bg-danger' : 'bg-accent',
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {appName(c) ? `${appName(c)} · ` : ''}
                      {SOURCE_LABEL[c.source]}
                    </p>
                    <p className="text-fg-muted">{problemText(c)}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    tooltip={f.hint}
                    onClick={() => {
                      fix.run(c);
                      if (f.kind === 'keys') onClose();
                    }}
                  >
                    {f.label}
                  </Button>
                </li>
              );
            })}
          </Section>
        )}
        {running.length > 0 && (
          <Section title="Syncing now">
            {running.map((j) => (
              <li key={j.id} className="flex items-center gap-2 py-1.5 text-fg-muted">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 animate-pulse rounded-full bg-accent motion-reduce:animate-none"
                />
                {j.title}
                {j.scope ? ` · ${j.scope}` : ''}
              </li>
            ))}
          </Section>
        )}
        <Section title="Your apps">
          {perApp.length === 0 && <li className="py-1.5 text-fg-muted">Nothing has synced yet.</li>}
          {perApp.map(({ app, list }) => {
            const worst = list.some((c) => c.status === 'error')
              ? 'bg-danger'
              : list.some((c) => c.status !== 'ok')
                ? 'bg-fg/30'
                : 'bg-success';
            const stopped = list
              .filter((c) => c.status === 'error')
              .map((c) => SOURCE_LABEL[c.source]);
            const fresh = list
              .filter((c) => c.lastSuccessAt !== null && c.status === 'ok')
              .map((c) => `${SOURCE_LABEL[c.source]} ${ago(c.lastSuccessAt ?? 0)}`);
            return (
              <li key={app.id} className="flex items-start gap-2.5 py-2">
                <Icon app={app} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-medium">
                    {app.name}
                    <span aria-hidden="true" className={cn('size-1.5 rounded-full', worst)} />
                  </p>
                  <p className="text-fg-muted">
                    {fresh.length > 0
                      ? fresh.join(' · ')
                      : stopped.length > 0
                        ? `Not syncing: ${stopped.join(', ')}`
                        : 'Waiting for the first sync'}
                  </p>
                </div>
              </li>
            );
          })}
        </Section>
      </div>
      <footer className="flex items-center gap-2 border-t border-border px-4 py-2.5">
        <Button
          size="sm"
          variant="secondary"
          tooltip="Check every connection now"
          {...(check.isPending ? { 'aria-busy': true } : {})}
          {...(workerDown ? { disabledReason: 'Background sync isn’t running' } : {})}
          onClick={() => {
            for (const c of connections)
              if (c.canCheck && c.source !== 'store')
                check.mutate({ source: c.source, scopeId: c.scopeId });
          }}
        >
          Check everything
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          tooltip="Every background task, with retries"
          onClick={() => {
            onClose();
            go('activity');
          }}
        >
          Background tasks
        </Button>
      </footer>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="mb-2 last:mb-0">
      <h3 className="text-[11px] font-semibold tracking-[0.06em] text-fg-muted uppercase">
        {title}
      </h3>
      <ul className="divide-y divide-border">{children}</ul>
    </section>
  );
}

/** The store icon when the app is linked to App Store Connect, else its initial. */
function Icon({ app }: { app: App }) {
  const url = useListing(app.ascAppId ? app.id : null).data?.iconUrl ?? null;
  return <AppIcon name={app.name} url={url} />;
}
