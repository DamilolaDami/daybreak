import { useId, useState } from 'react';
import {
  describeCadence,
  ScheduledPromptDraftSchema,
  WEEKDAYS,
  type ScheduleCadence,
  type ScheduledPrompt,
} from '@daybreak/contracts';
import { Button, Dialog, IconButton, TextField } from '@daybreak/ui';
import { CloseIcon, PencilIcon } from '../../icons';
import { AppErrorClient, useApps, useScheduleActions, useSchedules } from '../../lib/ipc';
import { Group, Row, Select } from './parts';

const ALL = 'all';
const message = (e: unknown) =>
  e instanceof AppErrorClient ? e.message : e ? 'Something went wrong. Try again.' : null;
const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

const LAST: Record<
  NonNullable<ScheduledPrompt['lastRun']>['status'],
  { dot: string; text: string }
> = {
  running: { dot: 'bg-accent', text: 'Running now' },
  drafted: { dot: 'bg-success', text: 'Left drafts' },
  nothing: { dot: 'bg-fg/35', text: 'Nothing to draft' },
  failed: { dot: 'bg-danger', text: 'Failed' },
  skipped: { dot: 'bg-accent', text: 'Skipped' },
};

function lastRun(s: ScheduledPrompt) {
  const r = s.lastRun;
  const next = s.nextRunAt ? `Next ${when(s.nextRunAt)}` : 'Paused';
  if (!r) return <>{next}</>;
  const l = LAST[r.status];
  const plans =
    r.status === 'drafted' ? ` ${r.planIds.length} plan${r.planIds.length === 1 ? '' : 's'}` : '';
  return (
    <>
      <span
        aria-hidden="true"
        className={`mr-1.5 inline-block size-1.5 rounded-full align-middle ${l.dot}`}
      />
      {l.text}
      {plans} · {when(r.at)} · {next}
    </>
  );
}

/** Agent tasks that run on a schedule. They read and draft; every change waits in Plans. */
export function ScheduledPrompts() {
  const q = useSchedules();
  const apps = useApps();
  const { remove, runNow } = useScheduleActions();
  const [editing, setEditing] = useState<ScheduledPrompt | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ScheduledPrompt | null>(null);
  const appName = (id: string | null) =>
    id ? (apps.data?.find((a) => a.id === id)?.name ?? 'Removed app') : 'Every app';

  return (
    <Group
      title="Scheduled prompts"
      action={
        <Button size="sm" variant="ghost" onClick={() => setEditing('new')}>
          Add prompt
        </Button>
      }
      footer="Scheduled prompts run on this Mac while Daybreak is open. They can read and draft, never apply: whatever they propose waits in Plans for you."
    >
      {q.isPending && <Row label="Loading…" />}
      {q.isError && (
        <Row label="Couldn’t load scheduled prompts." description={message(q.error)}>
          <Button size="sm" variant="ghost" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </Row>
      )}
      {q.data?.schedules.length === 0 && (
        <Row
          label="None yet"
          description="For example: “Every Monday, draft replies to all 1–2★ reviews” or “Every weekday, check crashes and draft a fix for anything new”."
        />
      )}
      {q.data?.schedules.map((s) => {
        const running = s.lastRun?.status === 'running';
        return (
          <Row
            key={s.id}
            label={<span className="font-normal [overflow-wrap:anywhere]">{s.prompt}</span>}
            description={
              <>
                {describeCadence(s.cadence)} · {appName(s.appId)} · {lastRun(s)}
              </>
            }
          >
            <Button
              size="sm"
              variant="ghost"
              tooltip="Run it now; it only drafts"
              {...(running
                ? { disabledReason: 'It is running now' }
                : runNow.isPending
                  ? { disabledReason: 'Starting…' }
                  : {})}
              onClick={() =>
                runNow.mutate(
                  { id: s.id },
                  {
                    onSuccess: (r) =>
                      setNotice(r.started ? 'Started. Drafts will appear in Plans.' : r.reason),
                  },
                )
              }
            >
              Run now
            </Button>
            <IconButton label="Edit scheduled prompt" size="sm" onClick={() => setEditing(s)}>
              <PencilIcon />
            </IconButton>
            <IconButton label="Delete scheduled prompt" size="sm" onClick={() => setDeleting(s)}>
              <CloseIcon />
            </IconButton>
          </Row>
        );
      })}
      {(notice || runNow.error) && (
        <p role="status" className="px-4 py-2 text-[13px] text-fg-muted">
          {notice ?? message(runNow.error)}
        </p>
      )}
      {deleting && (
        <DeleteDialog
          schedule={deleting}
          busy={remove.isPending}
          error={message(remove.error)}
          onDelete={() =>
            remove.mutate({ id: deleting.id }, { onSuccess: () => setDeleting(null) })
          }
          onClose={() => setDeleting(null)}
        />
      )}
      {editing && (
        <ScheduleDialog
          schedule={editing === 'new' ? null : editing}
          apps={(apps.data ?? []).map((a) => ({ value: a.id, label: a.name }))}
          onClose={() => setEditing(null)}
        />
      )}
    </Group>
  );
}

const EVERY: { value: ScheduleCadence['every']; label: string }[] = [
  { value: 'day', label: 'Every day' },
  { value: 'weekday', label: 'Every weekday' },
  { value: 'week', label: 'Every week' },
];
const HOURS = Array.from({ length: 24 }, (_, h) => ({
  value: h,
  label: new Date(2026, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' }),
}));

function ScheduleDialog({
  schedule,
  apps,
  onClose,
}: {
  schedule: ScheduledPrompt | null;
  apps: { value: string; label: string }[];
  onClose(): void;
}) {
  const id = useId();
  const { save } = useScheduleActions();
  const [prompt, setPrompt] = useState(schedule?.prompt ?? '');
  const [appId, setAppId] = useState<string>(schedule?.appId ?? ALL);
  const [engine, setEngine] = useState(schedule?.engine ?? 'claude');
  const [cadence, setCadence] = useState<ScheduleCadence>(
    schedule?.cadence ?? { every: 'week', weekday: 1, hour: 9 },
  );
  const [enabled, setEnabled] = useState(schedule?.enabled ?? true);
  const [touched, setTouched] = useState(false);
  const draft = ScheduledPromptDraftSchema.safeParse({
    prompt,
    appId: appId === ALL ? null : appId,
    engine,
    cadence,
    enabled,
  });
  const invalid =
    touched && !draft.success ? 'Write what the agent should do (3–1,000 characters).' : null;

  const submit = () => {
    setTouched(true);
    if (!draft.success) return;
    save.mutate({ id: schedule?.id ?? null, draft: draft.data }, { onSuccess: onClose });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      labelledBy={id}
      className="h-auto w-[min(580px,calc(100vw-48px))]"
    >
      <form
        data-autofocus
        className="flex flex-col gap-4 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div>
          <h2 id={id} className="text-lg font-semibold">
            {schedule ? 'Edit scheduled prompt' : 'Add a scheduled prompt'}
          </h2>
          <p className="mt-1 text-[13px] leading-5 text-fg-muted">
            The agent runs this on its own. It can read anything and draft plans, but nothing is
            sent or changed until you approve it in Plans.
          </p>
        </div>
        <TextField
          label="What should the agent do?"
          required
          value={prompt}
          maxLength={1000}
          placeholder="Draft replies to all 1–2★ reviews from the last week"
          error={invalid ?? message(save.error)}
          onChange={(e) => setPrompt(e.target.value)}
          onBlur={() => setTouched(true)}
        />
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 text-[13px]">
          <span className="font-medium">When</span>
          <span className="flex flex-wrap gap-2">
            <Select
              label="How often"
              value={cadence.every}
              options={EVERY}
              onChange={(every) => setCadence({ ...cadence, every })}
            />
            {cadence.every === 'week' && (
              <Select
                label="Day of the week"
                value={cadence.weekday}
                options={WEEKDAYS.map((d, i) => ({ value: i, label: d }))}
                onChange={(weekday) => setCadence({ ...cadence, weekday })}
              />
            )}
            <Select
              label="Time"
              value={cadence.hour}
              options={HOURS}
              onChange={(hour) => setCadence({ ...cadence, hour })}
            />
          </span>
          <span className="font-medium">App</span>
          <span>
            <Select
              label="App"
              value={appId}
              options={[{ value: ALL, label: 'Every app' }, ...apps]}
              onChange={setAppId}
            />
          </span>
          <span className="font-medium">Agent</span>
          <span>
            <Select
              label="Agent"
              value={engine}
              options={[
                { value: 'claude' as const, label: 'Claude Code' },
                { value: 'codex' as const, label: 'Codex' },
              ]}
              onChange={setEngine}
            />
          </span>
          <span className="font-medium">Status</span>
          <span>
            <Select
              label="Status"
              value={enabled ? 'on' : 'off'}
              options={[
                { value: 'on', label: 'On' },
                { value: 'off', label: 'Paused' },
              ]}
              onChange={(v) => setEnabled(v === 'on')}
            />
          </span>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={save.isPending}>
            {schedule ? 'Save changes' : 'Add prompt'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteDialog({
  schedule,
  busy,
  error,
  onDelete,
  onClose,
}: {
  schedule: ScheduledPrompt;
  busy: boolean;
  error: string | null;
  onDelete(): void;
  onClose(): void;
}) {
  const id = useId();
  return (
    <Dialog
      open
      onClose={onClose}
      labelledBy={id}
      className="h-auto w-[min(520px,calc(100vw-48px))]"
    >
      <div data-autofocus className="flex flex-col gap-4 p-6">
        <h2 id={id} className="text-lg font-semibold">
          Delete this scheduled prompt?
        </h2>
        <p className="text-fg-muted [overflow-wrap:anywhere]">“{schedule.prompt}”</p>
        <p className="text-[13px] text-fg-muted">
          It stops running. Plans it already drafted stay in Plans.
        </p>
        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Keep it
          </Button>
          <Button variant="destructive" loading={busy} onClick={onDelete}>
            Delete scheduled prompt
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
