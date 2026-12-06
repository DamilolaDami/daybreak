import { useState } from 'react';
import {
  AppCommandDraftSchema,
  envLines,
  joinCommand,
  parseEnvLines,
  splitCommand,
  type AppCommand,
  type CommandMode,
} from '@daybreak/contracts';
import { Button, TextArea, TextField } from '@daybreak/ui';
import { AppErrorClient, useCommandActions } from '../../lib/ipc';
import { Select } from './parts';

const TIMEOUTS = [5, 10, 15, 20, 30].map((m) => ({ value: m, label: `${m} minutes` }));
export const MODES: { value: CommandMode; label: string }[] = [
  { value: 'auto', label: 'Runs without asking' },
  { value: 'ask', label: 'Asks first' },
];

/**
 * Add a command by hand, or edit one on the list (`initial`). The worker
 * re-validates it and rejects duplicates.
 */
export function CommandForm({
  appId,
  initial,
  onDone,
}: {
  appId: string;
  initial?: AppCommand;
  onDone?: () => void;
}) {
  const { save } = useCommandActions();
  const [label, setLabel] = useState(initial?.label ?? '');
  const [command, setCommand] = useState(initial ? joinCommand(initial.argv) : '');
  const [cwd, setCwd] = useState(initial?.cwd ?? '');
  const [timeout, setTimeoutMinutes] = useState(initial?.timeoutMinutes ?? 10);
  const [mode, setMode] = useState<CommandMode>(initial?.mode ?? 'ask');
  const [env, setEnv] = useState(initial ? envLines(initial.env) : '');
  const [touched, setTouched] = useState(false);
  const parsed = AppCommandDraftSchema.safeParse({
    label: label.trim() || command.trim().slice(0, 60),
    argv: splitCommand(command),
    cwd: cwd.trim(),
    timeoutMinutes: timeout,
    mode,
    env: parseEnvLines(env),
  });
  const issue = (field: 'argv' | 'cwd' | 'env') =>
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
      aria-label={initial ? `Edit ${initial.label}` : 'Add a command'}
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (!parsed.success) return;
        save.mutate(
          { appId, id: initial?.id ?? null, command: parsed.data },
          {
            onSuccess: () => {
              setLabel('');
              setCommand('');
              setCwd('');
              setEnv('');
              setTouched(false);
              onDone?.();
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
          hint="Runs directly, not in a shell: no && or pipes. Set variables below."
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
      <TextArea
        label="Variables"
        rows={2}
        mono
        value={env}
        placeholder="FLUTTER_ENV=ci"
        hint="One NAME=value per line, set only for this command. Stored as plain text, so no secrets."
        error={issue('env')}
        onChange={(e) => setEnv(e.target.value)}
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
        {onDone && (
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="secondary" loading={save.isPending}>
          {initial ? 'Save changes' : 'Add command'}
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
