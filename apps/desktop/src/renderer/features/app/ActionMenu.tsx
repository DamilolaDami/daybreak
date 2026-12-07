import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button, IconButton, cn } from '@daybreak/ui';
import { MoreIcon } from '../../icons';

export type MenuAction = {
  label: string;
  /** A quieter second line: what it does, or why it can't run yet. */
  detail?: string;
  /** Set when the action can't run now; the item stays focusable and says why. */
  disabledReason?: string;
  danger?: boolean;
  onSelect(): void;
};

const WIDTH = 248;

/**
 * A "⋯" button with a short menu of actions, for rows that would otherwise
 * need a strip of buttons. Keyboard: Enter/Space/↓ opens, ↑↓ moves, Enter
 * picks, Esc closes and returns focus. Placement is measured when it opens.
 */
export function ActionMenu({
  label,
  actions,
  size = 'sm',
}: {
  label: string;
  actions: MenuAction[];
  size?: 'sm' | 'md';
}) {
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (at) items.current[active]?.focus();
  }, [at, active]);

  useEffect(() => {
    if (!at) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !trigger.current?.contains(t)) setAt(null);
    };
    const onScroll = () => setAt(null);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', onScroll);
    };
  }, [at]);

  const open = () => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const height = actions.length * 52 + 12;
    const below = r.bottom + 6 + height < window.innerHeight;
    setActive(0);
    setAt({
      top: below ? r.bottom + 6 : Math.max(8, r.top - 6 - height),
      left: Math.max(8, Math.min(r.right - WIDTH, window.innerWidth - WIDTH - 8)),
    });
  };
  const close = () => {
    setAt(null);
    trigger.current?.focus();
  };
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      // Inside a dialog, Esc should close the menu, not the dialog.
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = actions.length;
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
    } else if (e.key === 'Tab') {
      setAt(null);
    }
  };

  return (
    <>
      <IconButton
        ref={trigger}
        label={label}
        size={size}
        tipAlign="end"
        aria-haspopup="menu"
        aria-expanded={at !== null}
        aria-controls={at ? menuId : undefined}
        onClick={() => (at ? close() : open())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !at) {
            e.preventDefault();
            open();
          }
        }}
        className="text-fg-muted"
      >
        <MoreIcon />
      </IconButton>
      {at &&
        createPortal(
          <div
            ref={menu}
            id={menuId}
            role="menu"
            aria-label={label}
            onKeyDown={onMenuKey}
            style={{ top: at.top, left: at.left, width: WIDTH }}
            className="card fixed z-50 p-1.5"
          >
            {actions.map((a, i) => (
              <Button
                key={a.label}
                ref={(el) => {
                  items.current[i] = el;
                }}
                role="menuitem"
                variant="ghost"
                tabIndex={i === active ? 0 : -1}
                {...(a.disabledReason ? { disabledReason: a.disabledReason } : {})}
                onFocus={() => setActive(i)}
                onClick={() => {
                  if (a.disabledReason) return;
                  setAt(null);
                  a.onSelect();
                }}
                className={cn(
                  'h-auto w-full flex-col items-start gap-0 rounded-md px-2.5 py-1.5 text-left font-normal focus-visible:ring-offset-0',
                  a.danger ? 'text-danger hover:text-danger' : 'text-fg hover:text-fg',
                )}
              >
                <span className="text-[13px]">{a.label}</span>
                {(a.disabledReason ?? a.detail) && (
                  <span className="text-[11.5px] leading-4 text-fg-muted">
                    {a.disabledReason ?? a.detail}
                  </span>
                )}
              </Button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
