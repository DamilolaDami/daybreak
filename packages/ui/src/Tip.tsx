/**
 * The app's only tooltip (AGENTS.md §5.3). Never use the native `title`.
 *
 *   <Tip label="Draft replies" shortcut="⌘D"><Button>Draft</Button></Tip>
 *
 * - Opens ~300 ms after hover, immediately on keyboard focus.
 * - Closes on pointer leave, blur or Escape (WCAG 1.4.13), and stays open
 *   while the pointer is over the tip itself (hoverable).
 * - `role="tooltip"`, linked to the trigger with `aria-describedby` unless
 *   `describe={false}` (IconButton: the label is already the name).
 * - Flips side / shifts alignment to stay inside the viewport.
 * - Renders in the browser's top layer (popover), so no clipping container,
 *   stacking context or open dialog can hide it.
 */
import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from './cn';

export const TIP_OPEN_DELAY_MS = 300;
const CLOSE_GRACE_MS = 100;
const EDGE = 4;
const GAP = 6;

type Side = 'top' | 'bottom';
type Align = 'start' | 'center' | 'end';

export interface TipProps {
  label: ReactNode;
  /** A second, quieter line under the label. */
  hint?: ReactNode;
  /** Keyboard shortcut, shown as a tag after the label ("⌘J", "Y"). */
  shortcut?: string;
  side?: Side;
  align?: Align;
  /** Link the tip to the trigger with aria-describedby. Default true. */
  describe?: boolean;
  /** Layout classes for the wrapper (`ml-auto`, `min-w-0`). */
  className?: string;
  children: ReactElement<{ 'aria-describedby'?: string }>;
}

/** Pure placement maths, exported for tests. */
export function placeTip(
  req: { side: Side; align: Align },
  trigger: { top: number; bottom: number; left: number; right: number },
  tip: { width: number; height: number },
  viewport: { width: number; height: number },
): { side: Side; align: Align } {
  let side = req.side;
  if (side === 'top' && trigger.top - tip.height - GAP < EDGE) side = 'bottom';
  else if (side === 'bottom' && trigger.bottom + tip.height + GAP > viewport.height - EDGE)
    side = 'top';

  const left =
    req.align === 'start'
      ? trigger.left
      : req.align === 'end'
        ? trigger.right - tip.width
        : (trigger.left + trigger.right - tip.width) / 2;
  let align = req.align;
  if (left < EDGE) align = 'start';
  else if (left + tip.width > viewport.width - EDGE) align = 'end';
  return { side, align };
}

export function Tip({
  label,
  hint,
  shortcut,
  side = 'top',
  align = 'center',
  describe = true,
  className,
  children,
}: TipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [placed, setPlaced] = useState<{ side: Side; align: Align }>({ side, align });
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const openTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);

  const clear = useCallback(() => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
  }, []);

  // The tip is always in the DOM (just hidden), so it is measured right
  // before opening — in the event path, not in an effect.
  const openNow = useCallback(() => {
    const trigger = wrapRef.current?.getBoundingClientRect();
    const tip = tipRef.current;
    // Into the top layer first (still invisible until data-open) so it can be measured.
    if (tip && !tip.matches(':popover-open')) tip.showPopover?.();
    if (!trigger || !tip) {
      setPlaced({ side, align });
      setOpen(true);
      return;
    }
    const size = { width: tip.offsetWidth, height: tip.offsetHeight };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const p = placeTip({ side, align }, trigger, size, { width: vw, height: vh });
    const rawLeft =
      p.align === 'start'
        ? trigger.left
        : p.align === 'end'
          ? trigger.right - size.width
          : (trigger.left + trigger.right - size.width) / 2;
    setPlaced(p);
    setPos({
      left: Math.round(Math.min(Math.max(EDGE, rawLeft), vw - size.width - EDGE)),
      top: Math.round(p.side === 'top' ? trigger.top - size.height - GAP : trigger.bottom + GAP),
    });
    setOpen(true);
  }, [side, align]);

  const show = useCallback(
    (delay: number) => {
      clear();
      if (delay === 0) openNow();
      else openTimer.current = setTimeout(openNow, delay);
    },
    [clear, openNow],
  );

  const close = useCallback(() => {
    setOpen(false);
    const tip = tipRef.current;
    if (tip?.matches(':popover-open')) tip.hidePopover?.();
  }, []);

  const hide = useCallback(
    (grace = 0) => {
      clear();
      if (grace === 0) close();
      else closeTimer.current = setTimeout(close, grace);
    },
    [clear, close],
  );

  useEffect(() => clear, [clear]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, hide]);

  const trigger =
    describe && isValidElement(children)
      ? cloneElement(children, {
          'aria-describedby': cn(children.props['aria-describedby'], id) || undefined,
        })
      : children;

  return (
    <span
      ref={wrapRef}
      className={cn('relative inline-flex', className)}
      onPointerEnter={() => show(TIP_OPEN_DELAY_MS)}
      onPointerLeave={() => hide(CLOSE_GRACE_MS)}
      onFocus={(e) => {
        // Keyboard focus only; a mouse click that focuses the button should not pop it.
        if ((e.target as HTMLElement).matches?.(':focus-visible') !== false) show(0);
      }}
      onBlur={() => hide()}
    >
      {trigger}
      <span
        ref={tipRef}
        id={id}
        role="tooltip"
        popover="manual"
        aria-hidden={describe ? undefined : true}
        data-open={open || undefined}
        data-side={placed.side}
        onPointerEnter={() => clearTimeout(closeTimer.current)}
        style={{ left: pos.left, top: pos.top }}
        className={cn('tooltip', hint ? 'tooltip-stack w-max max-w-72' : 'whitespace-nowrap')}
      >
        {hint ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-medium">
              {label}
              {shortcut && <kbd className="tooltip-tag">{shortcut}</kbd>}
            </span>
            <span className="text-[11px] opacity-70">{hint}</span>
          </>
        ) : (
          <>
            {label}
            {shortcut && <kbd className="tooltip-tag">{shortcut}</kbd>}
          </>
        )}
      </span>
    </span>
  );
}
