import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { AgentEngine, AgentEngineStatus } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { CheckIcon, ChevronIcon } from '../../icons';
import { AgentMark } from './AgentMark';
import { ENGINES, engineDetail, engineLabel, isReady } from './agent-engine';

/**
 * Engine picker inside the composer: a quiet pill that opens a small menu
 * above it. Keyboard: Enter/Space/↓ opens, ↑↓ moves, Enter picks, Esc closes.
 */
export function EngineMenu({
  engine,
  engines,
  onPick,
  locked,
}: {
  engine: AgentEngine;
  engines: AgentEngineStatus[] | undefined;
  onPick: (e: AgentEngine) => void;
  locked: boolean;
}) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const current = engines?.find((e) => e.engine === engine);

  useEffect(() => {
    if (!open) return;
    items.current[active]?.focus();
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  const openMenu = () => {
    setActive(
      Math.max(
        0,
        ENGINES.findIndex((e) => e.id === engine),
      ),
    );
    setOpen(true);
  };

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + ENGINES.length) % ENGINES.length);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={wrap} className="relative">
      <Button
        ref={trigger}
        variant="ghost"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        tooltip={`Agent: ${engineDetail(engine, current)}`}
        {...(locked ? { disabledReason: 'Wait for the current reply to switch agents' } : {})}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            openMenu();
          }
        }}
        className="h-8 gap-2 rounded-lg pr-2 pl-1.5 text-[12.5px] font-medium text-fg"
      >
        <AgentMark engine={engine} size="sm" status={markStatus(current)} />
        {engineLabel(engine)}
        <span
          aria-hidden="true"
          className={cn('text-fg-muted transition-transform [&>svg]:size-3', open && 'rotate-180')}
        >
          <ChevronIcon />
        </span>
      </Button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Choose agent"
          onKeyDown={onMenuKey}
          className="card absolute bottom-full left-0 z-40 mb-2 w-72 p-1.5"
        >
          {ENGINES.map((e, i) => {
            const s = engines?.find((x) => x.engine === e.id);
            const selected = e.id === engine;
            return (
              <MenuRow
                key={e.id}
                ref={(el) => {
                  items.current[i] = el;
                }}
                selected={selected}
                tabIndex={i === active ? 0 : -1}
                onFocus={() => setActive(i)}
                onSelect={() => {
                  if (!selected) onPick(e.id);
                  close();
                }}
                engine={e.id}
                label={e.label}
                detail={engineDetail(e.id, s)}
                status={markStatus(s)}
              />
            );
          })}
          <p className="px-2.5 pt-1.5 pb-1 text-[11px] leading-4 text-fg-muted">
            Switching starts a new conversation.
          </p>
        </div>
      )}
    </div>
  );
}

function MenuRow({
  ref,
  selected,
  engine,
  label,
  detail,
  status,
  tabIndex,
  onFocus,
  onSelect,
}: {
  ref: (el: HTMLButtonElement | null) => void;
  selected: boolean;
  engine: AgentEngine;
  label: string;
  detail: string;
  status: 'ready' | 'unavailable' | null;
  tabIndex: number;
  onFocus: () => void;
  onSelect: () => void;
}) {
  return (
    <Button
      ref={ref}
      role="menuitemradio"
      aria-checked={selected}
      variant="ghost"
      tabIndex={tabIndex}
      onFocus={onFocus}
      onClick={onSelect}
      className="h-auto w-full justify-start gap-2.5 rounded-md px-2.5 py-2 text-left font-normal text-fg focus-visible:ring-offset-0"
    >
      <AgentMark engine={engine} size="md" status={status} />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium">{label}</span>
        <span className="block truncate text-[11.5px] text-fg-muted">{detail}</span>
      </span>
      <span
        aria-hidden="true"
        className={cn('text-accent [&>svg]:size-3.5', !selected && 'invisible')}
      >
        <CheckIcon />
      </span>
    </Button>
  );
}

const markStatus = (s: AgentEngineStatus | undefined): 'ready' | 'unavailable' | null =>
  !s ? null : isReady(s) ? 'ready' : 'unavailable';
