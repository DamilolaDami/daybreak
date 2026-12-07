import { useId, useState } from 'react';
import {
  joinCommand,
  type App,
  type AppCommand,
  type CommandSuggestion,
} from '@daybreak/contracts';
import { Button, Dialog, IconButton, cn } from '@daybreak/ui';
import { AppErrorClient, useAppCommands, useCommandActions } from '../../lib/ipc';
import { InfoIcon } from '../../icons';
import { CommandForm, MODES } from './CommandForm';
import { ReleaseBuilds } from './ReleaseBuilds';
import { TestCommandSection } from './TestCommand';
import { Mono } from './parts';
import { useCommandsDialog } from './commands-dialog-state';

const HOW_IT_RUNS =
  'Each run uses a fresh copy of the latest commit, never your open folder. No shell, and none of Daybreak’s keys. Anything not set to “Runs without asking” shows you a card in chat first.';

/**
 * Where the user lists the commands agents may run (ADR 0022). The agent
 * can also propose changes here, but only as a plan the user approves
 * (ADR 0025).
 */
export function CommandsDialog({ app, onClose }: { app: App; onClose(): void }) {
  const id = useId();
  const q = useAppCommands(app.id);
  const { save, remove } = useCommandActions();
  /** The one form open at a time: a new command, or the id being edited. */
  const [open, setOpen] = useState<string | null>(null);
  const busy = save.isPending || remove.isPending;
  const error = save.error ?? remove.error;
  return (
    <Dialog open onClose={onClose} labelledBy={id} className="w-[min(640px,calc(100vw-48px))]">
      <div data-autofocus className="flex flex-col gap-6 p-6">
        <header>
          <div className="flex items-center gap-1">
            <h2 id={id} className="text-lg font-semibold">
              Commands for {app.name}
            </h2>
            <IconButton
              size="sm"
              label="How commands run"
              hint={HOW_IT_RUNS}
              tipAlign="start"
              className="text-fg-muted"
            >
              <InfoIcon />
            </IconButton>
          </div>
          <p className="mt-0.5 text-[13px] leading-5 text-fg-muted">
            Programs the agent can run to check your code, like analyze, lint or tests.
          </p>
        </header>

        <section aria-labelledby={`${id}-list`} className="flex flex-col gap-2">
          <div className="flex min-h-8 items-center justify-between gap-3">
            <h3 id={`${id}-list`} className="text-[13px] font-semibold">
              Your commands
            </h3>
            {open !== 'new' && (
              <Button size="sm" variant="secondary" onClick={() => setOpen('new')}>
                Add command
              </Button>
            )}
          </div>
          {open === 'new' && (
            <div className="rounded-lg border border-border p-3">
              <CommandForm appId={app.id} onDone={() => setOpen(null)} />
            </div>
          )}
          {q.isPending ? (
            <p className="text-[13px] text-fg-muted">Loading…</p>
          ) : q.isError ? (
            <p role="alert" className="text-[13px] text-danger">
              Couldn’t load the commands. Close this and try again.
            </p>
          ) : q.data.commands.length === 0 ? (
            open !== 'new' && (
              <p className="text-[13px] text-fg-muted">
                None yet. Add one, or pick from what Daybreak found below.
              </p>
            )
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {q.data.commands.map((c) => (
                <CommandRow
                  key={c.id}
                  appId={app.id}
                  command={c}
                  busy={busy}
                  editing={open === c.id}
                  onEdit={(on) => setOpen(on ? c.id : null)}
                  onRemove={() => remove.mutate({ appId: app.id, id: c.id })}
                />
              ))}
            </ul>
          )}
          {error && open === null && (
            <p role="alert" className="text-[13px] text-danger">
              {error instanceof AppErrorClient ? error.message : 'Couldn’t save. Try again.'}
            </p>
          )}
        </section>

        {q.data && q.data.suggestions.length > 0 && (
          <section aria-labelledby={`${id}-found`} className="flex flex-col gap-2">
            <h3 id={`${id}-found`} className="text-[13px] font-semibold">
              Found in your repo
            </h3>
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {q.data.suggestions.map((s) => (
                <SuggestionRow
                  key={`${s.cwd}:${s.argv.join('\u0000')}`}
                  suggestion={s}
                  busy={busy}
                  onAdd={() =>
                    save.mutate({
                      appId: app.id,
                      id: null,
                      command: {
                        label: s.label,
                        argv: s.argv,
                        cwd: s.cwd,
                        timeoutMinutes: s.timeoutMinutes,
                        mode: s.mode,
                        env: s.env,
                      },
                    })
                  }
                />
              ))}
            </ul>
          </section>
        )}

        <TestCommandSection app={app} />

        <ReleaseBuilds appId={app.id} />

        <div className="flex justify-end">
          <Button variant="ghost" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

const modeLabel = (mode: AppCommand['mode']) => MODES.find((m) => m.value === mode)?.label ?? mode;

/** Where it runs, its limit and its variables, in one muted line. */
function details(c: AppCommand) {
  const vars = Object.keys(c.env);
  return [
    c.cwd ? `in ${c.cwd}` : null,
    `stops after ${c.timeoutMinutes} min`,
    vars.length ? `sets ${vars.join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function CommandRow({
  appId,
  command: c,
  busy,
  editing,
  onEdit,
  onRemove,
}: {
  appId: string;
  command: AppCommand;
  busy: boolean;
  editing: boolean;
  onEdit(on: boolean): void;
  onRemove(): void;
}) {
  const saving = busy ? { disabledReason: 'Saving…' } : {};
  if (editing)
    return (
      <li className="p-3">
        <CommandForm appId={appId} initial={c} onDone={() => onEdit(false)} />
      </li>
    );
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-2 text-[13px]">
          <span className="font-medium">{c.label}</span>
          <span className="flex items-center gap-1.5 text-[12px] text-fg-muted">
            <span
              aria-hidden="true"
              className={cn('size-1.5 rounded-full', c.mode === 'auto' ? 'bg-success' : 'bg-fg/30')}
            />
            {modeLabel(c.mode)}
          </span>
        </p>
        <p className="truncate text-[12px] text-fg-muted">
          <Mono>{joinCommand(c.argv)}</Mono> · {details(c)}
        </p>
      </div>
      <Button size="sm" variant="ghost" {...saving} onClick={() => onEdit(true)}>
        Edit
      </Button>
      <Button
        size="sm"
        variant="ghost"
        tooltip="The agent will have to ask before running it"
        {...saving}
        onClick={onRemove}
      >
        Remove
      </Button>
    </li>
  );
}

function SuggestionRow({
  suggestion: s,
  busy,
  onAdd,
}: {
  suggestion: CommandSuggestion;
  busy: boolean;
  onAdd(): void;
}) {
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">{s.label}</p>
        <p className="truncate text-[12px] text-fg-muted">
          <Mono>{joinCommand(s.argv)}</Mono>
          {s.cwd ? ` · in ${s.cwd}` : ''} · from {s.source}
        </p>
      </div>
      <Button
        size="sm"
        variant="ghost"
        tooltip={`Add it as “${modeLabel(s.mode)}”`}
        {...(busy ? { disabledReason: 'Saving…' } : {})}
        onClick={onAdd}
      >
        Add
      </Button>
    </li>
  );
}

/** Mounted once in App: opened from Settings → Apps or the command palette. */
export function CommandsDialogHost() {
  const { app, close } = useCommandsDialog();
  return app ? <CommandsDialog app={app} onClose={close} /> : null;
}
