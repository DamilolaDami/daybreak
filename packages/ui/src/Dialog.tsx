import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from './cn';

export interface DialogProps {
  open: boolean;
  /** Esc, the close button, or the parent deciding to close. */
  onClose: () => void;
  /** Accessible name: the id of the visible title element. */
  labelledBy: string;
  describedBy?: string;
  className?: string;
  children: ReactNode;
}

/**
 * Modal dialog on the native <dialog> element: showModal() gives a real focus
 * trap, Esc to close, an inert background and top-layer stacking for free.
 * A backdrop click does not close it, so a half-filled form is never lost.
 */
export function Dialog({
  open,
  onClose,
  labelledBy,
  describedBy,
  className,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const restoreFocus = useRef<Element | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      restoreFocus.current = document.activeElement;
      d.showModal();
      // Start on the first control of the content, not the close button.
      d.querySelector<HTMLElement>(
        '[data-autofocus] :is(button, input, textarea, select, summary, [tabindex="0"])',
      )?.focus();
    } else if (!open && d.open) {
      d.close();
      (restoreFocus.current as HTMLElement | null)?.focus?.();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={cn(
        // Size to content up to a cap that leaves the window visible around it;
        // long content scrolls inside rather than being clipped. h-fit, not h-auto:
        // a modal dialog is inset 0, so auto height stretches it to the cap.
        'dialog [&:not([open])]:hidden m-auto h-fit max-h-[min(720px,calc(100vh-96px))] w-[min(880px,calc(100vw-48px))] overflow-y-auto p-0',
        'rounded-2xl border border-card-border bg-bg text-fg shadow-2xl',
        className,
      )}
    >
      {open && children}
    </dialog>
  );
}
