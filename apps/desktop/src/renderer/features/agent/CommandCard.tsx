import { useEffect, useRef, useState } from 'react';
import { joinCommand, type CommandRunStatus, type CommandRunView } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { TerminalIcon } from '../../icons';
import { AppErrorClient, call, useCommandActions, usePlan, usePlanAction } from '../../lib/ipc';
import { useCommandOutput } from '../../lib/command-output';
import { useUi } from '../../lib/ui-store';

const STATUS: Record<CommandRunStatus, { dot: string; label: string }> = {
  waiting: { dot: 'bg-accent', label: 'Waiting for you' },
  running: { dot: 'bg-info', label: 'Running' },
  passed: { dot: 'bg-success', label: 'Finished' },
  failed: { dot: 'bg-danger', label: 'Failed' },
  stopped: { dot: 'bg-fg/30', label: 'Stopped' },
  declined: { dot: 'bg-fg/30', label: 'Not run' },
};

const seconds = (ms: number) =>
  ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`;

/**
 * A command the agent asked to run (ADR 0022). Listed commands appear already
 * running; anything else waits here for Run, Always allow or Don't run. Run
 * approves the one-step plan behind the card, so the plan engine runs it.
 */
export function CommandCard({ run }: { run: CommandRunView }) {
  const plan = usePlan(run.planId);
  const status = liveStatus(run, plan.data?.status);
  const output = useCommandOutput((s) => s.output[run.id]) ?? run.result?.tail ?? '';
  const line = joinCommand(run.argv);
  const s = STATUS[status];
  const detail =
    run.result && status !== 'running'
      ? `${run.result.timedOut ? `Stopped after ${run.timeoutMinutes} min` : run.result.exitCode !== null ? `Exit code ${run.result.exitCode}` : 'No exit code'} · ${seconds(run.result.durationMs)}`
      : null;

  return (
    <section aria-label={`Command: ${line}`} className="card overflow-hidden">
      <div className="flex gap-3 px-3.5 py-3">
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent [&>svg]:size-4"
        >
          <TerminalIcon />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] leading-5 font-semibold">
            {status === 'waiting' ? `Run a command in ${run.appName}?` : (run.label ?? 'Command')}
          </p>
          <pre className="mt-1 overflow-x-auto rounded-md bg-surface-1 px-2 py-1 font-mono text-[12px] leading-5 whitespace-pre-wrap break-all">
            <span aria-hidden="true" className="text-fg-muted select-none">
              ${' '}
            </span>
            {line}
          </pre>
          <p className="mt-1 text-[12px] leading-5 text-fg-muted">
            In {run.cwd ? <span className="font-mono">{run.cwd}</span> : 'the repo root'}, in a copy
            of the latest commit{run.withUncommitted ? ' with your uncommitted changes' : ''}. Your
            checkout isn’t touched.
            {run.keepChanges ? ' Files it changes are kept for you to review as a branch.' : ''}
          </p>
          {run.reason && (
            <p className="mt-1 text-[12px] leading-5 text-fg-muted">Why: {run.reason}</p>
          )}
          <p role="status" className="mt-1 flex items-center gap-1.5 text-[11.5px] text-fg-muted">
            <span aria-hidden="true" className={cn('size-1.5 rounded-full', s.dot)} />
            {s.label}
            {detail && <span> · {detail}</span>}
          </p>
        </div>
      </div>
      {output && <Output text={output} live={status === 'running'} />}
      {run.keepChanges && run.result?.changedFiles && <Changed files={run.result.changedFiles} />}
      <Actions run={run} status={status} line={line} />
    </section>
  );
}

/** Final events win; until then a plan's status says whether it is waiting or running. */
function liveStatus(run: CommandRunView, planStatus: string | undefined): CommandRunStatus {
  if (run.status !== 'waiting' && run.status !== 'running') return run.status;
  if (!run.planId) return run.status;
  if (planStatus === 'approved' || planStatus === 'running') return 'running';
  if (planStatus === 'discarded') return 'declined';
  if (planStatus === 'succeeded') return 'passed';
  if (planStatus === 'failed' || planStatus === 'partial') return 'failed';
  return run.status;
}

/** What a keepChanges run changed. Proposing them is the agent's next step. */
function Changed({ files }: { files: string[] }) {
  return (
    <div className="border-t border-border px-3.5 py-2.5 text-[12px] leading-5">
      <p className="font-medium">
        {files.length
          ? `Changed ${files.length} file${files.length === 1 ? '' : 's'}`
          : 'Changed no tracked files'}
      </p>
      {files.length > 0 && (
        <ul className="mt-0.5 font-mono text-[11.5px] text-fg-muted">
          {files.slice(0, 6).map((f) => (
            <li key={f} className="truncate">
              {f}
            </li>
          ))}
          {files.length > 6 && <li>and {files.length - 6} more</li>}
        </ul>
      )}
    </div>
  );
}

function Output({ text, live }: { text: string; live: boolean }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    // Follow new output while it runs, like a terminal.
    if (live && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [text, live]);
  return (
    <pre
      ref={ref}
      role="log"
      aria-label="Command output"
      tabIndex={0}
      className="mx-3.5 mb-3 max-h-56 overflow-auto rounded-md border border-border bg-surface-1 px-2.5 py-2 font-mono text-[11.5px] leading-[18px] whitespace-pre-wrap break-all outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {text}
    </pre>
  );
}

function Actions({
  run,
  status,
  line,
}: {
  run: CommandRunView;
  status: CommandRunStatus;
  line: string;
}) {
  const { approve, discard } = usePlanAction();
  const { save } = useCommandActions();
  const openPlan = useUi((s) => s.openPlan);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = approve.isPending || discard.isPending || save.isPending;
  const fail = (err: unknown) =>
    setError(err instanceof AppErrorClient ? err.message : 'Something went wrong. Try again.');

  const runIt = () => {
    if (!run.planId) return;
    setError(null);
    approve.mutate({ planId: run.planId }, { onError: fail });
  };
  const allow = () => {
    if (!run.planId) return;
    setError(null);
    save.mutate(
      {
        appId: run.appId,
        id: null,
        command: {
          label: line.length > 60 ? `${line.slice(0, 59)}…` : line,
          argv: run.argv,
          cwd: run.cwd,
          timeoutMinutes: run.timeoutMinutes,
          mode: 'auto',
        },
      },
      { onSuccess: runIt, onError: fail },
    );
  };

  let buttons: React.ReactNode = null;
  if (status === 'waiting' && run.planId)
    buttons = (
      <>
        <Button
          size="sm"
          variant="ghost"
          tooltip="Tell the agent no; nothing runs"
          {...(busy ? { disabledReason: 'Working…' } : {})}
          onClick={() => {
            if (run.planId) discard.mutate(run.planId, { onError: fail });
          }}
        >
          Don’t run
        </Button>
        <span className="flex-1" />
        <Button
          size="sm"
          variant="secondary"
          tooltip={`Run it now, and next time without asking (Settings → Apps → Commands)`}
          loading={save.isPending}
          {...(approve.isPending ? { disabledReason: 'Starting…' } : {})}
          onClick={allow}
        >
          Always allow
        </Button>
        <Button
          size="sm"
          variant="primary"
          tooltip="Run it this once"
          loading={approve.isPending}
          {...(save.isPending ? { disabledReason: 'Starting…' } : {})}
          onClick={runIt}
        >
          Run
        </Button>
      </>
    );
  else if (status === 'running')
    buttons = (
      <>
        <span className="flex-1" />
        <Button
          size="sm"
          variant="secondary"
          tooltip="Stop the command and everything it started"
          loading={stopping}
          onClick={() => {
            setStopping(true);
            call('commands.stop', { runId: run.id })
              .catch(fail)
              .finally(() => setStopping(false));
          }}
        >
          Stop
        </Button>
      </>
    );
  else if (run.planId && status !== 'declined')
    buttons = (
      <>
        <span className="flex-1" />
        <Button
          size="sm"
          variant="ghost"
          tooltip="See this run in Plans"
          onClick={() => run.planId && openPlan(run.planId)}
        >
          View in Plans
        </Button>
      </>
    );
  if (!buttons && !error) return null;
  return (
    <footer className="border-t border-border bg-surface-1/60 px-3.5 py-2.5">
      {error && (
        <p role="alert" className="mb-2 text-[12px] text-danger">
          {error}
        </p>
      )}
      {buttons && <div className="flex items-center gap-2">{buttons}</div>}
    </footer>
  );
}
