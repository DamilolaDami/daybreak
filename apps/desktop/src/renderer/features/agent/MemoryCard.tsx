import type { MemoryProposal } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { SparkIcon } from '../../icons';
import { useAgent } from '../../lib/agent-store';
import { AppErrorClient, useSaveMemory } from '../../lib/ipc';

/**
 * A note the agent suggests remembering. Nothing is saved until the user
 * clicks Save; the note then shows in Settings → Agents, where it can be
 * edited or deleted.
 */
export function MemoryCard({
  proposal: p,
  state,
}: {
  proposal: MemoryProposal;
  state: 'open' | 'saved' | 'dismissed';
}) {
  const setState = useAgent((s) => s.setMemoryState);
  const save = useSaveMemory();
  const error =
    save.error instanceof AppErrorClient
      ? save.error.message
      : save.error
        ? 'Couldn’t save the note. Try again.'
        : null;

  const onSave = () =>
    save.mutate(
      { appId: p.appId, text: p.text, source: 'agent' },
      { onSuccess: () => setState(p.id, 'saved') },
    );

  return (
    <section
      aria-label="Suggested note"
      className={cn('card overflow-hidden', state === 'dismissed' && 'opacity-60')}
    >
      <header className="flex items-center gap-2 border-b border-border px-3.5 py-2.5">
        <span aria-hidden="true" className="text-accent [&>svg]:size-3.5">
          <SparkIcon />
        </span>
        <span className="text-[11.5px] font-medium text-fg-muted">
          Remember {p.appName ? `for ${p.appName}` : 'for every app'}
        </span>
        <span className="ml-auto text-[11px] text-fg-muted">
          {state === 'saved' ? 'Saved' : state === 'dismissed' ? 'Dismissed' : 'Not saved yet'}
        </span>
      </header>
      <div className="flex flex-col gap-1.5 px-3.5 py-3">
        <p className="text-[13.5px] leading-5">{p.text}</p>
        {p.reason && <p className="text-[12px] leading-5 text-fg-muted">{p.reason}</p>}
        {error && (
          <p role="alert" className="text-[12px] leading-5 text-danger">
            {error}
          </p>
        )}
      </div>
      {state === 'open' && (
        <footer className="flex items-center justify-end gap-2 border-t border-border bg-surface-1/60 px-3.5 py-2.5">
          <Button size="sm" variant="ghost" onClick={() => setState(p.id, 'dismissed')}>
            Dismiss
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={save.isPending}
            tooltip="The agent reads saved notes in new chats. Edit or delete them in Settings → Agents"
            onClick={onSave}
          >
            Save note
          </Button>
        </footer>
      )}
    </section>
  );
}
