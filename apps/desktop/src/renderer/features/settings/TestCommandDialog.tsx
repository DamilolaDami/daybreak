import { useId, useState } from 'react';
import { joinCommand, splitCommand, TestCommandSchema, type App } from '@daybreak/contracts';
import { Button, Dialog, TextField } from '@daybreak/ui';
import { AppErrorClient, useSetTestCommand, useTestCommand } from '../../lib/ipc';
import { Select } from './parts';

const TIMEOUTS = [5, 10, 15, 20, 30].map((m) => ({ value: m, label: `${m} minutes` }));

/**
 * The one place a test command is set. Daybreak runs it only inside a fix
 * branch's worktree, as a step of a plan the user approved (ADR 0020).
 */
export function TestCommandDialog({ app, onClose }: { app: App; onClose(): void }) {
  const id = useId();
  const q = useTestCommand(app.id);
  return (
    <Dialog
      open
      onClose={onClose}
      labelledBy={id}
      className="h-auto w-[min(600px,calc(100vw-48px))]"
    >
      <div data-autofocus className="flex flex-col gap-4 p-6">
        <div>
          <h2 id={id} className="text-lg font-semibold">
            Tests for {app.name}
          </h2>
          <p className="mt-1 text-[13px] leading-5 text-fg-muted">
            When the agent drafts a fix branch, the plan runs this command in the branch’s own
            folder before committing. If the tests fail, nothing is committed.
          </p>
        </div>
        {q.isPending ? (
          <p className="text-[13px] text-fg-muted">Loading…</p>
        ) : q.isError ? (
          <p role="alert" className="text-[13px] text-danger">
            Couldn’t load the test command. Close this and try again.
          </p>
        ) : (
          <Form app={app} initial={q.data.testCommand} onClose={onClose} />
        )}
      </div>
    </Dialog>
  );
}

function Form({
  app,
  initial,
  onClose,
}: {
  app: App;
  initial: { argv: string[]; cwd: string; timeoutMinutes: number } | null;
  onClose(): void;
}) {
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
  const serverError =
    save.error instanceof AppErrorClient
      ? save.error.message
      : save.error
        ? 'Couldn’t save. Try again.'
        : null;

  const submit = () => {
    setTouched(true);
    if (!parsed.success) return;
    save.mutate({ appId: app.id, testCommand: parsed.data }, { onSuccess: onClose });
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <TextField
        label="Command"
        mono
        value={command}
        placeholder="flutter test"
        hint="Runs directly, not in a shell: no &&, pipes or variables. For more steps, point it at a script in your repo."
        error={issue('argv')}
        onChange={(e) => setCommand(e.target.value)}
        onBlur={() => setTouched(true)}
      />
      <TextField
        label="Run in folder"
        mono
        value={cwd}
        placeholder="The repo root"
        hint="Relative to the repo root, like ios or android. Leave empty for the root."
        error={issue('cwd')}
        onChange={(e) => setCwd(e.target.value)}
        onBlur={() => setTouched(true)}
      />
      <div className="flex items-center justify-between gap-4">
        <span className="text-[13px] font-medium">Stop after</span>
        <Select
          label="Stop the tests after"
          value={timeout}
          options={TIMEOUTS}
          onChange={setTimeoutMinutes}
        />
      </div>
      {serverError && (
        <p role="alert" className="text-[13px] text-danger">
          {serverError}
        </p>
      )}
      <div className="flex items-center gap-2">
        {initial && (
          <Button
            variant="ghost"
            tooltip="Fix branches will commit without running tests"
            loading={save.isPending}
            onClick={() =>
              save.mutate({ appId: app.id, testCommand: null }, { onSuccess: onClose })
            }
          >
            Remove command
          </Button>
        )}
        <span className="flex-1" />
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={save.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}
