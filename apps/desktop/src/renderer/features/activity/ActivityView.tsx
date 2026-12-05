import { useState } from 'react';
import { activityErrorMessage } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { useActivity, useActivityAction } from '../../lib/activity';
import { useUi } from '../../lib/ui-store';

const when = (at: number | null) => (at === null ? 'Not recorded' : new Date(at).toLocaleString());
const STATUSES = { queued: 'Queued', running: 'Running', done: 'Finished', dead: 'Failed' };
export function ActivityView() {
  const [tab, setTab] = useState<'jobs' | 'connections'>('jobs');
  const [page, setPage] = useState(0);
  const snapshot = useActivity();
  const action = useActivityAction();
  const data = snapshot.data?.data;
  const ready = snapshot.data?.worker === 'ready';
  const openSettings = useUi((s) => s.openSettings);
  const rows = data?.connections.slice(page * 50, (page + 1) * 50) ?? [];
  return (
    <div className="h-full overflow-auto p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold">Background tasks</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Every sync Daybreak runs in the background, for when something needs a closer look.
              Day to day, the sync status in the sidebar shows what needs you.
            </p>
          </div>
          <Button onClick={() => void snapshot.refetch()} aria-busy={snapshot.isFetching}>
            Refresh activity
          </Button>
        </div>
        {snapshot.isPending && <p role="status">Checking the background worker…</p>}
        {snapshot.error && <p role="alert">Could not load activity. Try refreshing.</p>}
        {snapshot.data && (
          <div className="border-b border-border pb-4 text-sm" role="status">
            <p>
              ● Worker{' '}
              {ready
                ? 'ready'
                : snapshot.data.worker === 'unavailable'
                  ? 'unavailable'
                  : 'not responding'}
            </p>
            {!ready && (
              <p className="mt-1 text-fg-muted">
                Restart Daybreak to reconnect the worker. Actions are paused.
                {data ? ` Showing the last snapshot from ${when(data.at)}.` : ''}
              </p>
            )}
            {data && (
              <p className="mt-2 text-fg-muted">
                {data.counts.running} running · {data.counts.queued} queued · {data.counts.failed}{' '}
                failed
              </p>
            )}
          </div>
        )}
        {action.error && (
          <p role="alert" className="text-sm">
            {action.error.message}
          </p>
        )}
        {action.isSuccess && (
          <p role="status" className="text-sm">
            Sync queued. Activity refreshes automatically.
          </p>
        )}
        <div className="flex gap-2" aria-label="Activity views">
          <Button aria-pressed={tab === 'jobs'} onClick={() => setTab('jobs')}>
            Jobs
          </Button>
          <Button aria-pressed={tab === 'connections'} onClick={() => setTab('connections')}>
            Connections
          </Button>
        </div>
        {data && tab === 'jobs' && (
          <section aria-label="Recent jobs" className="space-y-4">
            <p className="text-sm text-fg-muted">
              Latest 50 tasks, with active work first. Finished means the task returned; check
              Connections for sync results. Older tasks may have no recorded timestamps.
            </p>
            {data.jobs.length === 0 && (
              <p>No background tasks yet. Connect a store to begin syncing.</p>
            )}
            {data.jobs.map((job) => (
              <article
                key={job.id}
                className="flex items-start justify-between gap-4 border-b border-border pb-4"
              >
                <div className="min-w-0 text-sm">
                  <h2 className="font-medium">
                    {job.title}
                    {job.scope ? ` · ${job.scope}` : ''}
                  </h2>
                  <p className="mt-1">
                    ● {STATUSES[job.status]} · Attempt {job.attempts} of {job.maxAttempts}
                  </p>
                  <p className="mt-1 text-fg-muted">
                    {job.status === 'queued'
                      ? `Scheduled ${when(job.runAt)}`
                      : job.status === 'running'
                        ? `Started ${when(job.startedAt)}`
                        : `Finished ${when(job.finishedAt)}`}
                  </p>
                  {job.hasError && (
                    <p className="mt-1 text-fg-muted">{activityErrorMessage(job.errorCode)}</p>
                  )}
                </div>
                {job.canRetry && (
                  <Button
                    aria-disabled={!ready || action.isPending}
                    onClick={() => {
                      if (ready && !action.isPending) action.mutate({ jobId: job.id });
                    }}
                    tooltip="Run this read-only sync again"
                  >
                    {job.status === 'done' ? 'Run again' : 'Retry sync'}
                  </Button>
                )}
              </article>
            ))}
          </section>
        )}
        {data && tab === 'connections' && (
          <section aria-label="Connections" className="space-y-4">
            {data.connections.length === 0 && (
              <p>
                No sync connections configured.{' '}
                <Button onClick={() => openSettings('keys')}>Open Store keys</Button>
              </p>
            )}
            {rows.map((c) => (
              <article
                key={c.id}
                className="flex items-start justify-between gap-4 border-b border-border pb-4 text-sm"
              >
                <div>
                  <h2 className="font-medium">{c.label}</h2>
                  <p className="mt-1 text-fg-muted">
                    {c.detail} ·{' '}
                    {c.status === 'ok'
                      ? '● Last check passed'
                      : c.status === 'error'
                        ? '● Needs attention'
                        : c.status === 'setup'
                          ? '● Setup required'
                          : '● Not checked yet'}
                  </p>
                  <p className="mt-1 text-fg-muted">
                    Last attempt: {when(c.attemptedAt)}
                    <br />
                    Last success: {when(c.lastSuccessAt)}
                  </p>
                  {c.errorCode && <p className="mt-1">{activityErrorMessage(c.errorCode)}</p>}
                  {c.status === 'setup' && (
                    <p className="mt-1 text-fg-muted">
                      Complete report settings or link a Sentry project in Store keys.
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button onClick={() => openSettings('keys')}>Settings</Button>
                  {c.canCheck && c.source !== 'store' && (
                    <Button
                      aria-disabled={!ready || action.isPending}
                      onClick={() => {
                        if (ready && !action.isPending && c.source !== 'store')
                          action.mutate({ source: c.source, scopeId: c.scopeId });
                      }}
                    >
                      Check now
                    </Button>
                  )}
                </div>
              </article>
            ))}
            {data.connections.length > 50 && (
              <div className="flex items-center gap-3">
                <Button onClick={() => setPage(Math.max(0, page - 1))} aria-disabled={page === 0}>
                  Previous
                </Button>
                <span>
                  Page {page + 1} of {Math.ceil(data.connections.length / 50)}
                </span>
                <Button
                  onClick={() => {
                    if ((page + 1) * 50 < data.connections.length) setPage(page + 1);
                  }}
                  aria-disabled={(page + 1) * 50 >= data.connections.length}
                >
                  Next
                </Button>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
