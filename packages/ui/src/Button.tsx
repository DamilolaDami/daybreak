import type { ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from 'react';
import { cn } from './cn';
import { pressHandlers } from './press';
import { Tip } from './Tip';

type Variant = 'primary' | 'secondary' | 'ghost' | 'destructive';
type Size = 'sm' | 'md';

type NativeProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title' | 'disabled' | 'type'>;

export interface ButtonProps extends NativeProps {
  variant?: Variant;
  size?: Size;
  type?: 'button' | 'submit';
  /** Extra context in a Tip. The visible text stays the accessible name. */
  tooltip?: ReactNode;
  shortcut?: string;
  /**
   * Disables the button but keeps it focusable (aria-disabled), and shows
   * the reason in the tooltip. Prefer this over a silent disabled state.
   */
  disabledReason?: string;
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export const buttonBase =
  'inline-flex select-none items-center justify-center gap-1.5 rounded-md font-medium ' +
  // .press (styles.css): color fades plus the damped spring on tap.
  'press outline-none ' +
  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg ' +
  'aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-busy:cursor-progress';

// Primary/destructive/secondary carry depth (styles.css .btn-solid/.btn-raised);
// ghost stays flat for toolbars, tabs and segmented controls.
const variants: Record<Variant, string> = {
  primary: 'btn-solid [--btn-fill:var(--accent)] text-accent-fg',
  secondary: 'btn-raised text-fg',
  ghost: 'text-fg-muted hover:bg-surface-2 hover:text-fg',
  destructive: 'btn-solid [--btn-fill:var(--danger)] text-danger-fg',
};

// Heights keep the 24px minimum target (WCAG 2.5.8); md is the toolbar size.
const sizes: Record<Size, string> = {
  sm: 'h-7 px-2.5 text-xs',
  md: 'h-8 px-3 text-sm',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  tooltip,
  shortcut,
  disabledReason,
  loading = false,
  className,
  onClick,
  children,
  ...rest
}: ButtonProps) {
  const inert = Boolean(disabledReason) || loading;
  const handle = (e: MouseEvent<HTMLButtonElement>) => {
    if (inert) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };

  const button = (
    <button
      {...rest}
      {...pressHandlers(rest)}
      type={type}
      aria-disabled={inert || undefined}
      aria-busy={loading || undefined}
      onClick={handle}
      className={cn(buttonBase, variants[variant], sizes[size], className)}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );

  const tipLabel = disabledReason ?? tooltip;
  if (!tipLabel && !shortcut) return button;
  return (
    <Tip label={tipLabel ?? children} {...(shortcut ? { shortcut } : {})}>
      {button}
    </Tip>
  );
}

function Spinner() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="size-3.5 animate-spin motion-reduce:animate-none"
    >
      <circle
        cx="8"
        cy="8"
        r="6"
        fill="none"
        stroke="currentColor"
        strokeOpacity=".25"
        strokeWidth="2"
      />
      <path
        d="M14 8a6 6 0 0 0-6-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
