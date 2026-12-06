import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from './cn';

export interface TextFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'title' | 'id'
> {
  label: string;
  /** Help text under the field. */
  hint?: ReactNode;
  /** Error text; also sets aria-invalid. */
  error?: string | null;
  /** Monospace input for ids and keys. */
  mono?: boolean;
  /** Content inside the right edge of the input (a status icon, a button). */
  trailing?: ReactNode;
  /** Keep the label for screen readers only (compact toolbars). */
  hideLabel?: boolean;
  ref?: Ref<HTMLInputElement>;
}

/** Labelled input with hint and error wired to aria-describedby. */
export function TextField({
  label,
  hint,
  error,
  mono,
  trailing,
  hideLabel,
  className,
  ...rest
}: TextFieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className={cn('text-[13px] font-medium text-fg', hideLabel && 'sr-only')}>
        {label}
        {rest.required === false || rest.required === undefined ? null : (
          <span aria-hidden="true" className="ml-0.5 text-fg-muted">
            *
          </span>
        )}
      </label>
      <div className="relative">
        <input
          {...rest}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={[errId, hintId].filter(Boolean).join(' ') || undefined}
          className={cn(
            'h-9 w-full rounded-lg border bg-bg px-3 text-[13.5px] text-fg outline-none transition-colors',
            'placeholder:text-fg-muted/70 focus-visible:ring-2 focus-visible:ring-ring/60',
            error ? 'border-danger' : 'border-border hover:border-fg/25',
            mono && 'font-mono text-[12.5px] tracking-tight',
            trailing ? 'pr-9' : null,
          )}
        />
        {trailing && (
          <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center">
            {trailing}
          </span>
        )}
      </div>
      {error && (
        <p id={errId} className="text-[12px] leading-4 text-danger">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-[12px] leading-4 text-fg-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export interface TextAreaProps extends Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'title' | 'id'
> {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  /** Monospace text, for code-like values. */
  mono?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}

/** Multi-line TextField: same label, hint and error wiring; grows from `rows`. */
export function TextArea({
  label,
  hint,
  error,
  mono,
  className,
  rows = 4,
  ...rest
}: TextAreaProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-fg">
        {label}
        {rest.required ? (
          <span aria-hidden="true" className="ml-0.5 text-fg-muted">
            *
          </span>
        ) : null}
      </label>
      <textarea
        {...rest}
        id={id}
        rows={rows}
        // field-sizing ignores rows, so rows sets the starting height (20px lines + padding).
        style={{ minHeight: `calc(${rows} * 1.25rem + 1rem + 2px)` }}
        aria-invalid={error ? true : undefined}
        aria-describedby={[errId, hintId].filter(Boolean).join(' ') || undefined}
        className={cn(
          'field-sizing-content max-h-64 w-full resize-none rounded-lg border bg-bg px-3 py-2 text-[13.5px] leading-5 text-fg outline-none transition-colors',
          'placeholder:text-fg-muted/70 focus-visible:ring-2 focus-visible:ring-ring/60',
          error ? 'border-danger' : 'border-border hover:border-fg/25',
          mono && 'font-mono text-[12.5px] tracking-tight',
        )}
      />
      {error && (
        <p id={errId} className="text-[12px] leading-4 text-danger">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-[12px] leading-4 text-fg-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
