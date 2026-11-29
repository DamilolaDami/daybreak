import type { ReactNode } from 'react';
import { cn } from '@daybreak/ui';
import { ChevronIcon } from '../../icons';

/** One settings page: a title, a line on what it is for, then groups. */
export function Page({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex w-full max-w-[760px] flex-col gap-8 px-8 pt-8 pb-16">
      <header>
        <h2 className="text-[22px] leading-tight font-bold tracking-[-0.02em]">{title}</h2>
        <p className="mt-1.5 text-[13.5px] leading-5 text-fg-muted">{description}</p>
      </header>
      {children}
    </div>
  );
}

/** A titled card of rows, like a group in System Settings. */
export function Group({
  title,
  action,
  footer,
  children,
}: {
  title?: string;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      {(title || action) && (
        <div className="mb-2 flex min-h-8 items-center gap-3 px-1">
          {title && <h3 className="text-[13px] font-semibold">{title}</h3>}
          {action && <div className="ml-auto">{action}</div>}
        </div>
      )}
      <div className="card divide-y divide-border overflow-hidden">{children}</div>
      {footer && <p className="mt-2 px-1 text-[12px] leading-[1.45] text-fg-muted">{footer}</p>}
    </section>
  );
}

/** Label and explanation on the left, the control or value on the right. */
export function Row({
  label,
  description,
  icon,
  children,
  className,
}: {
  label: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center gap-4 px-4 py-3.5', className)}>
      {icon && <span className="shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] leading-5 font-medium">{label}</div>
        {description && (
          <div className="mt-0.5 text-[12.5px] leading-[1.45] text-fg-muted">{description}</div>
        )}
      </div>
      {children !== undefined && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}

/** Status as a colored dot plus plain text (never a chip). */
export function Status({ tone, children }: { tone: 'ok' | 'warn' | 'off'; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12.5px] whitespace-nowrap text-fg-muted">
      <span
        aria-hidden="true"
        className={cn(
          'size-1.5 rounded-full',
          tone === 'ok' ? 'bg-success' : tone === 'warn' ? 'bg-accent' : 'bg-fg/30',
        )}
      />
      {children}
    </span>
  );
}

export function Mono({ children }: { children: ReactNode }) {
  return (
    <span className="font-mono text-[12px] [overflow-wrap:anywhere] text-fg/80">{children}</span>
  );
}

/** A keyboard shortcut, shown in the same mono style as tooltips. */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-[5px] border border-border bg-fg/[0.04] px-1.5 py-0.5 font-mono text-[11.5px] text-fg/80">
      {children}
    </kbd>
  );
}

export const fmtUsd = (micros: number) =>
  `$${(micros / 1_000_000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** An on/off switch: a native checkbox with role="switch", so keyboard and AT work for free. */
export function Switch({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <span className="relative inline-flex h-6 w-10 shrink-0">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer absolute inset-0 z-10 size-full cursor-pointer appearance-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed"
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-fg/15 transition-opacity peer-checked:bg-accent peer-disabled:opacity-50"
      />
      <span
        aria-hidden="true"
        className="absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-sm peer-checked:translate-x-4"
      />
    </span>
  );
}

/** A native select, styled to sit in a Row. */
export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <span className="relative inline-flex max-w-full shrink-0">
      <select
        aria-label={label}
        value={String(value)}
        disabled={disabled}
        onChange={(e) => {
          const o = options.find((x) => String(x.value) === e.target.value);
          if (o) onChange(o.value);
        }}
        className="h-8 rounded-lg border border-border bg-card appearance-none pr-9 pl-2.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-fg [&>svg]:size-3.5',
          disabled && 'opacity-50',
        )}
      >
        <ChevronIcon />
      </span>
    </span>
  );
}
