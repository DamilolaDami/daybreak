import { useId, useState } from 'react';
import {
  joinCommand,
  type App,
  type AppCommand,
  type CommandSuggestion,
} from '@daybreak/contracts';
import { Button, Dialog } from '@daybreak/ui';
import { AppErrorClient, useAppCommands, useCommandActions } from '../../lib/ipc';
import { CommandForm, MODES } from './CommandForm';
import { ReleaseBuilds } from './ReleaseBuilds';
import { Mono, Select } from './parts';
import { useCommandsDialog } from './commands-dialog-state';

/**
 * The only place commands are added or changed (ADR 0022). The agent can run
 * "Runs without asking" ones straight away; every other command shows a card
 * in chat first. Commands run in a copy of the latest commit.
 */
export function CommandsDialog({ app, onClose }: { app: App; onClose(): void }) {
  const id = useId();
  const q = useAppCommands(app.id);
  const { save, remove } = useCommandActions();
  const error = save.error ?? remove.error;
  return (
    <Dialog open onClose={onClose} labelledBy={id} className="w-[min(680px,calc(100vw-48px))]">
      <div data-autofocus className="flex flex-col gap-5 p-6">
        <div>
          <h2 id={id} className="text-lg font-semibold">
            Commands for {app.name}
          </h2>
          <p className="mt-1 text-[13px] leading-5 text-fg-muted">
            The agent runs these in a fresh copy of the latest commit, never your checkout, with no
            shell and none of Daybreak’s keys. “Runs without asking” starts as soon as the agent
            asks. Anything else, listed or not, shows you a card in chat first.
          </p>
        </div>

        <section aria-labelledby={`${id}-allowed`} className="flex flex-col gap-2">
          <h3 id={`${id}-allowed`} className="text-[13px] font-semibold">
            Allowed
          </h3>
          {q.isPending ? (
            <p className="text-[13px] text-fg-muted">Loading…</p>
          ) : q.isError ? (
            <p role="alert" className="text-[13px] text-danger">
              Couldn’t load the commands. Close this and try again.
            </p>
          ) : q.data.commands.length === 0 ? (
            <p className="text-[13px] text-fg-muted">
              None yet. Add one below, or pick from what Daybreak found in your repo.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {q.data.commands.map((c) => (
                <CommandRow
                  key={c.id}
                  appId={app.id}
                  command={c}
                  busy={save.isPending || remove.isPending}
                  onMode={(mode) =>
                    save.mutate({ appId: app.id, id: c.id, command: { ...c, mode } })
                  }
                  onRemove={() => remove.mutate({ appId: app.id, id: c.id })}
                />
              ))}
            </ul>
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
                  busy={save.isPending}
                  onAdd={() => {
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
                    });
                  }}
                />
              ))}
            </ul>
          </section>
        )}

        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error instanceof AppErrorClient ? error.message : 'Couldn’t save. Try again.'}
          </p>
        )}

        <section aria-labelledby={`${id}-add`} className="flex flex-col gap-2">
          <h3 id={`${id}-add`} className="text-[13px] font-semibold">
            Add a command
          </h3>
          <CommandForm appId={app.id} />
        </section>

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

const where = (cwd: string) => (cwd ? ` · in ${cwd}` : '');

function CommandRow({
  appId,
  command: c,
  busy,
  onMode,
  onRemove,
}: {
  appId: string;
  command: AppCommand;
  busy: boolean;
  onMode(mode: AppCommand['mode']): void;
  onRemove(): void;
}) {
  const [editing, setEditing] = useState(false);
  const vars = Object.keys(c.env);
  return (
    <li className="flex flex-col gap-3 px-3 py-2.5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium">{c.label}</p>
          <p className="truncate text-[12px] text-fg-muted">
            <Mono>{joinCommand(c.argv)}</Mono>
            {where(c.cwd)} · stops after {c.timeoutMinutes} min
            {vars.length ? ` · sets ${vars.join(', ')}` : ''}
          </p>
        </div>
        <Select
          label={`When the agent asks to run ${c.label}`}
          value={c.mode}
          options={MODES}
          disabled={busy}
          onChange={onMode}
        />
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={editing}
          {...(busy ? { disabledReason: 'Saving…' } : {})}
          onClick={() => setEditing((v) => !v)}
        >
          Edit
        </Button>
        <Button
          size="sm"
          variant="ghost"
          tooltip="The agent will have to ask before running it"
          {...(busy ? { disabledReason: 'Saving…' } : {})}
          onClick={onRemove}
        >
          Remove
        </Button>
      </div>
      {editing && <CommandForm appId={appId} initial={c} onDone={() => setEditing(false)} />}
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
  const mode = MODES.find((m) => m.value === s.mode)?.label ?? s.mode;
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">{s.label}</p>
        <p className="truncate text-[12px] text-fg-muted">
          <Mono>{joinCommand(s.argv)}</Mono>
          {where(s.cwd)} · from {s.source}
        </p>
      </div>
      <Button
        size="sm"
        variant="secondary"
        tooltip={`Add it as “${mode}”`}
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
