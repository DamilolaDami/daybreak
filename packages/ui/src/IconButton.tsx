import type { ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from 'react';
import { buttonBase } from './Button';
import { cn } from './cn';
import { pressHandlers } from './press';
import { Tip } from './Tip';

type NativeProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'title' | 'disabled' | 'type' | 'aria-label' | 'children'
>;

export interface IconButtonProps extends NativeProps {
  /** Required. Becomes the accessible name AND the tooltip, so they never drift. */
  label: string;
  /** The icon. Rendered aria-hidden. */
  children: ReactNode;
  hint?: ReactNode;
  shortcut?: string;
  /** Toggle buttons: sets aria-pressed. */
  pressed?: boolean;
  disabledReason?: string;
  size?: 'sm' | 'md';
  tipSide?: 'top' | 'bottom';
  tipAlign?: 'start' | 'center' | 'end';
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
  label,
  children,
  hint,
  shortcut,
  pressed,
  disabledReason,
  size = 'md',
  tipSide = 'top',
  tipAlign = 'center',
  className,
  onClick,
  ...rest
}: IconButtonProps) {
  const inert = Boolean(disabledReason);
  const handle = (e: MouseEvent<HTMLButtonElement>) => {
    if (inert) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };
  return (
    <Tip
      label={disabledReason ? `${label} · ${disabledReason}` : label}
      side={tipSide}
      align={tipAlign}
      // The label is the accessible name; describing it again would read it twice.
      describe={false}
      {...(hint ? { hint } : {})}
      {...(shortcut ? { shortcut } : {})}
    >
      <button
        {...rest}
        {...pressHandlers(rest)}
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        aria-disabled={inert || undefined}
        onClick={handle}
        className={cn(
          buttonBase,
          'text-fg-muted hover:bg-surface-2 hover:text-fg aria-pressed:bg-surface-3 aria-pressed:text-fg',
          // 28px / 32px targets, above the 24px WCAG 2.5.8 minimum.
          size === 'sm' ? 'size-7' : 'size-8',
          // Small targets need a deeper dip for the press to register.
          '[--press-scale:0.88]',
          className,
        )}
      >
        <span aria-hidden="true" className="inline-flex [&>svg]:size-4">
          {children}
        </span>
      </button>
    </Tip>
  );
}
