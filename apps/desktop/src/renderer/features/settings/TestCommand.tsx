import { useId, useState } from 'react';
import {
  joinCommand,
  splitCommand,
  TestCommandSchema,
  type App,
  type TestCommand as Saved,
} from '@daybreak/contracts';
import { Button, IconButton, TextField } from '@daybreak/ui';
import { AppErrorClient, useSetTestCommand, useTestCommand } from '../../lib/ipc';
import { InfoIcon } from '../../icons';
import { Mono, Select } from './parts';

const TIMEOUTS = [5, 10, 15, 20, 30].map((m) => ({ value: m, label: `${m} minutes` }));
const message = (e: unknown) =>
  e instanceof AppErrorClient ? e.message : e ? 'Couldn’t save. Try again.' : null;

/**
 * The test command fix branches run before committing (ADR 0020). It lives in
 * the Commands dialog so everything the agent may run is set up in one place.
 */
export function TestCommandSection({ app }: { app: App }) {
  const id = useId();
  const q = useTestCommand(app.id);
  const save = useSetTestCommand();
  const [editing, setEditing] = useState(false);
  const saved = q.data?.testCommand ?? null;
  return (
    <section
      aria-labelledby={`${id}-h`}
      className="flex flex-col gap-2 border-t border-border pt-5"
    >
      <div className="flex items-center gap-1">
        <h3 id={`${id}-h`} className="text-[13px] font-semibold">
          Tests for fix branches
        </h3>
        <IconButton
          size="sm"
          label="When this runs"
          hint="When the agent drafts a crash fix, the plan runs this in the fix branch’s own folder before committing. If the tests fail, nothing is committed."
          tipAlign="start"
          className="text-fg-muted"
        >
          <InfoIcon />
        </IconButton>
      </div>
      {q.isPending ? (
        <p className="text-[13px] text-fg-muted">Loading…</p>
      ) : q.isError ? (
        <p role="alert" className="text-[13px] text-danger">
          Couldn’t load the test command.
        </p>
      ) : (
        <div className="rounded-lg border border-border">
          {editing ? (
            <div className="p-3">
              <TestForm app={app} initial={saved} onDone={() => setEditing(false)} />
            </div>
          ) : (
            <div className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium">Test command</p>
                <p className="truncate text-[12px] text-fg-muted">
                  {saved ? (
                    <>
                      <Mono>{joinCommand(saved.argv)}</Mono>
                      {saved.cwd ? ` · in ${saved.cwd}` : ''} · stops after {saved.timeoutMinutes}{' '}
                      min
                    </>
                  ) : (
                    'Not set: fix branches are committed without running tests'
                  )}
                </p>
              </div>
              <Button
                size="sm"
                variant={saved ? 'ghost' : 'secondary'}
                onClick={() => setEditing(true)}
              >
                {saved ? 'Edit' : 'Set up'}
              </Button>
              {saved && (
                <Button
                  size="sm"
                  variant="ghost"
                  tooltip="Fix branches will commit without running tests"
                  {...(save.isPending ? { disabledReason: 'Saving…' } : {})}
                  onClick={() => save.mutate({ appId: app.id, testCommand: null })}
                >
                  Remove
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {!editing && save.error && (
        <p role="alert" className="text-[13px] text-danger">
          {message(save.error)}
        </p>
      )}
    </section>
  );
}

function TestForm({ app, initial, onDone }: { app: App; initial: Saved | null; onDone(): void }) {
  const [command, setCommand] = useState(initial ? joinCommand(initial.argv) : '');
  const [cwd, setCwd] = useState(initial?.cwd ?? '');
  const [timeout, setTimeoutMinutes] = useState(initial?.timeoutMinutes ?? 10);
  const [touched, setTouched] = useState(false);
  const save = useSetTestCommand();
  const parsed = TestCommandSchema.safeParse({
    argv: splitCommand(command),
    cwd: cwd.trim(),
    timeoutMinutes: timeout,
  });
  const issue = (field: 'argv' | 'cwd') =>
    touched && !parsed.success
      ? (parsed.error.issues.find((i) => i.path[0] === field)?.message ?? null)
      : null;

  return (
    <form
      aria-label="Test command"
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (parsed.success)
          save.mutate({ appId: app.id, testCommand: parsed.data }, { onSuccess: onDone });
      }}
    >
      <div className="grid grid-cols-2 items-start gap-3">
        <TextField
          label="Command"
          mono
          autoFocus
          value={command}
          placeholder="flutter test"
          hint="No shell, so no && or pipes."
          error={issue('argv')}
          onChange={(e) => setCommand(e.target.value)}
          onBlur={() => setTouched(true)}
        />
        <TextField
          label="Run in folder"
          mono
          value={cwd}
          placeholder="The repo root"
          hint="Inside the repo, like ios."
          error={issue('cwd')}
          onChange={(e) => setCwd(e.target.value)}
          onBlur={() => setTouched(true)}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <span aria-hidden="true" className="text-[13px] font-medium text-fg">
            Stop after
          </span>
          <Select
            label="Stop the tests after"
            value={timeout}
            options={TIMEOUTS}
            onChange={setTimeoutMinutes}
          />
        </div>
        <span className="flex-1" />
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={save.isPending}>
          Save
        </Button>
      </div>
      {save.error && (
        <p role="alert" className="text-[13px] text-danger">
          {message(save.error)}
        </p>
      )}
    </form>
  );
}
