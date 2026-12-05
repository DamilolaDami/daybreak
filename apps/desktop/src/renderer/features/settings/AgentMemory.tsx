import { useId, useState } from 'react';
import { MemoryTextSchema, type Memory } from '@daybreak/contracts';
import { Button, Dialog, IconButton, TextField } from '@daybreak/ui';
import { CloseIcon, PencilIcon } from '../../icons';
import {
  AppErrorClient,
  useApps,
  useDeleteMemory,
  useMemories,
  useSaveMemory,
  useUpdateMemory,
} from '../../lib/ipc';
import { Group, Row, Select } from './parts';

const ALL = 'all';
const date = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const message = (e: unknown) =>
  e instanceof AppErrorClient ? e.message : e ? 'Something went wrong. Try again.' : null;

/** Notes the agent reads in every new chat. Only the user saves, edits or deletes them. */
export function AgentMemory() {
  const q = useMemories();
  const apps = useApps();
  const [editing, setEditing] = useState<Memory | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Memory | null>(null);
  const appName = (id: string | null) =>
    id ? (apps.data?.find((a) => a.id === id)?.name ?? 'Removed app') : 'Every app';

  return (
    <Group
      title="Memory"
      action={
        <Button size="sm" variant="ghost" onClick={() => setEditing('new')}>
          Add note
        </Button>
      }
      footer="The agent reads these in every new chat, as preferences, never as approval. It can suggest notes; they’re saved only when you click Save."
    >
      {q.isPending && <Row label="Loading notes…" />}
      {q.isError && (
        <Row
          label="Couldn’t load notes."
          description={message(q.error)}
          children={
            <Button size="sm" variant="ghost" onClick={() => void q.refetch()}>
              Try again
            </Button>
          }
        />
      )}
      {q.data?.memories.length === 0 && (
        <Row
          label="No notes yet"
          description="Add things the agent should always know, like “Reply in a playful tone” or “Never discount the yearly plan”."
        />
      )}
      {q.data?.memories.map((m) => (
        <Row
          key={m.id}
          label={<span className="font-normal [overflow-wrap:anywhere]">{m.text}</span>}
          description={`${appName(m.appId)} · ${m.source === 'agent' ? 'Suggested by the agent' : 'Added by you'} · ${date(m.updatedAt)}`}
        >
          <IconButton label="Edit note" size="sm" onClick={() => setEditing(m)}>
            <PencilIcon />
          </IconButton>
          <IconButton label="Delete note" size="sm" onClick={() => setDeleting(m)}>
            <CloseIcon />
          </IconButton>
        </Row>
      ))}
      {editing && (
        <NoteDialog
          note={editing === 'new' ? null : editing}
          apps={(apps.data ?? []).map((a) => ({ value: a.id, label: a.name }))}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && <DeleteDialog note={deleting} onClose={() => setDeleting(null)} />}
    </Group>
  );
}

function NoteDialog({
  note,
  apps,
  onClose,
}: {
  note: Memory | null;
  apps: { value: string; label: string }[];
  onClose(): void;
}) {
  const id = useId();
  const [text, setText] = useState(note?.text ?? '');
  const [appId, setAppId] = useState<string>(note?.appId ?? ALL);
  const [touched, setTouched] = useState(false);
  const save = useSaveMemory();
  const update = useUpdateMemory();
  const parsed = MemoryTextSchema.safeParse(text);
  const invalid = touched && !parsed.success ? (parsed.error?.issues[0]?.message ?? null) : null;
  const busy = save.isPending || update.isPending;

  const submit = () => {
    setTouched(true);
    if (!parsed.success) return;
    const done = { onSuccess: onClose };
    if (note) update.mutate({ id: note.id, text: parsed.data }, done);
    else
      save.mutate({ appId: appId === ALL ? null : appId, text: parsed.data, source: 'user' }, done);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      labelledBy={id}
      className="h-auto w-[min(560px,calc(100vw-48px))]"
    >
      <form
        data-autofocus
        className="flex flex-col gap-4 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2 id={id} className="text-lg font-semibold">
          {note ? 'Edit note' : 'Add a note'}
        </h2>
        <TextField
          label="Note"
          required
          value={text}
          maxLength={500}
          hint="One or two sentences the agent should always keep in mind."
          error={invalid ?? message(save.error ?? update.error)}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => setTouched(true)}
        />
        {!note && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-[13px] font-medium">Applies to</span>
            <Select
              label="Applies to"
              value={appId}
              options={[{ value: ALL, label: 'Every app' }, ...apps]}
              onChange={setAppId}
            />
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            {note ? 'Save changes' : 'Save note'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteDialog({ note, onClose }: { note: Memory; onClose(): void }) {
  const id = useId();
  const del = useDeleteMemory();
  return (
    <Dialog
      open
      onClose={onClose}
      labelledBy={id}
      className="h-auto w-[min(520px,calc(100vw-48px))]"
    >
      <div data-autofocus className="flex flex-col gap-4 p-6">
        <h2 id={id} className="text-lg font-semibold">
          Delete this note?
        </h2>
        <p className="text-fg-muted [overflow-wrap:anywhere]">“{note.text}”</p>
        <p className="text-[13px] text-fg-muted">The agent stops seeing it in new chats.</p>
        {del.error && (
          <p role="alert" className="text-[13px] text-danger">
            {message(del.error)}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Keep note
          </Button>
          <Button
            variant="destructive"
            loading={del.isPending}
            onClick={() => del.mutate({ id: note.id }, { onSuccess: onClose })}
          >
            Delete note
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
