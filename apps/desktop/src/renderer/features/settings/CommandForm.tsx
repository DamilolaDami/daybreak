import { useState } from 'react';
import { AppCommandDraftSchema, splitCommand, type CommandMode } from '@daybreak/contracts';
import { Button, TextField } from '@daybreak/ui';
import { AppErrorClient, useCommandActions } from '../../lib/ipc';
import { Select } from './parts';

const TIMEOUTS = [5, 10, 15, 20, 30].map((m) => ({ value: m, label: `${m} minutes` }));
export const MODES: { value: CommandMode; label: string }[] = [
  { value: 'auto', label: 'Runs without asking' },
  { value: 'ask', label: 'Asks first' },
];

/** Add one command by hand. The worker re-validates it and rejects duplicates. */
export function CommandForm({ appId }: { appId: string }) {
  const { save } = useCommandActions();
  const [label, setLabel] = useState('');
  const [command, setCommand] = useState('');
  const [cwd, setCwd] = useState('');
  const [timeout, setTimeoutMinutes] = useState(10);
  const [mode, setMode] = useState<CommandMode>('ask');
  const [touched, setTouched] = useState(false);
  const parsed = AppCommandDraftSchema.safeParse({
    label: label.trim() || command.trim().slice(0, 60),
    argv: splitCommand(command),
    cwd: cwd.trim(),
    timeoutMinutes: timeout,
    mode,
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

  return (
    <form
      aria-label="Add a command"
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (!parsed.success) return;
        save.mutate(
          { appId, id: null, command: parsed.data },
          {
            onSuccess: () => {
              setLabel('');
              setCommand('');
              setCwd('');
              setTouched(false);
            },
          },
        );
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Command"
          mono
          value={command}
          placeholder="flutter analyze"
          hint="Runs directly, not in a shell: no &&, pipes or variables."
          error={issue('argv')}
          onChange={(e) => setCommand(e.target.value)}
          onBlur={() => setTouched(true)}
        />
        <TextField
          label="Name"
          value={label}
          placeholder="Analyze"
          hint="What the chat card calls it."
          onChange={(e) => setLabel(e.target.value)}
        />
      </div>
      <TextField
        label="Run in folder"
        mono
        value={cwd}
        placeholder="The repo root"
        hint="Relative to the repo root, like ios or android."
        error={issue('cwd')}
        onChange={(e) => setCwd(e.target.value)}
        onBlur={() => setTouched(true)}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Select label="When the agent asks" value={mode} options={MODES} onChange={setMode} />
        <Select
          label="Stop the command after"
          value={timeout}
          options={TIMEOUTS}
          onChange={setTimeoutMinutes}
        />
        <span className="flex-1" />
        <Button type="submit" variant="secondary" loading={save.isPending}>
          Add command
        </Button>
      </div>
      {serverError && (
        <p role="alert" className="text-[13px] text-danger">
          {serverError}
        </p>
      )}
    </form>
  );
}
