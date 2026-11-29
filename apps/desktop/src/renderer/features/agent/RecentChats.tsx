import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, IconButton, cn } from '@daybreak/ui';
import { ClockIcon } from '../../icons';
import { useAgent } from '../../lib/agent-store';
import { call } from '../../lib/ipc';
import { ago } from '../../lib/time';
import { AgentMark } from './AgentMark';

/** Saved conversations, newest first. Picking one restores it. */
export function RecentChats() {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const { threadId, openThread, pending } = useAgent();
  const threads = useQuery({
    queryKey: ['chat.list'],
    queryFn: () => call('chat.list', {}),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);
  useEffect(() => {
    if (open && threads.data?.length) items.current[0]?.focus();
  }, [open, threads.data]);

  const onKey = (e: KeyboardEvent) => {
    const list = items.current.filter(Boolean) as HTMLButtonElement[];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
    }
  };

  return (
    <div ref={wrap} className="relative">
      <IconButton
        label="Recent chats"
        size="sm"
        tipSide="bottom"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        pressed={open}
        {...(pending ? { disabledReason: 'Wait for the current reply' } : {})}
        onClick={() => setOpen((o) => !o)}
      >
        <ClockIcon />
      </IconButton>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Recent chats"
          onKeyDown={onKey}
          className="card absolute top-full right-0 z-40 mt-2 w-80 p-1.5"
        >
          {threads.isPending ? (
            <p className="px-3 py-2 text-[12.5px] text-fg-muted">Loading…</p>
          ) : !threads.data?.length ? (
            <p className="px-3 py-2 text-[12.5px] text-fg-muted">No saved chats yet.</p>
          ) : (
            threads.data.map((t, i) => (
              <Button
                key={t.id}
                ref={(el) => {
                  items.current[i] = el;
                }}
                role="menuitem"
                variant="ghost"
                onClick={() => {
                  void openThread(t.id);
                  setOpen(false);
                }}
                className={cn(
                  'h-auto w-full justify-start gap-2.5 rounded-md px-2.5 py-2 text-left font-normal text-fg',
                  t.id === threadId && 'bg-fg/[0.05]',
                )}
              >
                <AgentMark engine={t.engine} size="xs" />
                <span className="min-w-0 flex-1 truncate text-[13px]">{t.title || 'New chat'}</span>
                <span className="shrink-0 text-[11.5px] text-fg-muted">{ago(t.updatedAt)}</span>
              </Button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
