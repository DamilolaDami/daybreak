import type { ReactNode } from 'react';
import { Button, cn } from '@daybreak/ui';
import { CheckIcon } from '../../../icons';

/** A large selectable card (radio or checkbox semantics). */
export function ChoiceCard({
  role,
  checked,
  onToggle,
  icon,
  title,
  detail,
}: {
  role: 'radio' | 'checkbox';
  checked: boolean;
  onToggle: () => void;
  icon?: ReactNode;
  title: string;
  detail?: ReactNode;
}) {
  return (
    <Button
      role={role}
      aria-checked={checked}
      variant="ghost"
      onClick={onToggle}
      className={cn(
        'card h-auto w-full items-start justify-start gap-3 px-4 py-3.5 text-left font-normal text-fg hover:bg-card',
        checked ? 'ring-2 ring-accent' : 'hover:ring-1 hover:ring-fg/15',
      )}
    >
      {icon && (
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 [&>svg]:size-4"
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-medium">{title}</span>
        {detail && (
          <span className="mt-0.5 block text-[12.5px] leading-5 text-fg-muted">{detail}</span>
        )}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 flex size-[18px] shrink-0 items-center justify-center border [&>svg]:size-3',
          role === 'radio' ? 'rounded-full' : 'rounded-[5px]',
          checked ? 'border-accent bg-accent text-accent-fg' : 'border-fg/25',
        )}
      >
        {checked && <CheckIcon />}
      </span>
    </Button>
  );
}

/** Collapsible "where do I find this" help, on native <details>. */
export function HelpSteps({
  summary,
  steps,
  link,
}: {
  summary: string;
  steps: ReactNode[];
  link?: { href: string; label: string };
}) {
  return (
    <details className="group rounded-xl border border-border bg-surface-1 px-4 py-3 text-[12.5px] leading-5">
      <summary className="cursor-pointer list-none font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden="true"
          className="mr-1.5 inline-block text-fg-muted transition-transform group-open:rotate-90"
        >
          ›
        </span>
        {summary}
      </summary>
      <ol className="mt-2.5 ml-5 list-decimal space-y-1.5 text-fg-muted marker:text-fg-muted/70">
        {steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      {link && (
        <a
          href={link.href}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-block font-medium text-accent underline-offset-2 hover:underline focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {link.label} ↗
        </a>
      )}
    </details>
  );
}

export function Notice({
  tone,
  children,
}: {
  tone: 'error' | 'success' | 'info';
  children: ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-lg px-3 py-2.5 text-[12.5px] leading-5',
        tone === 'error' && 'bg-danger/10 text-danger',
        tone === 'success' && 'bg-success/10 text-fg',
        tone === 'info' && 'bg-surface-2 text-fg-muted',
      )}
    >
      {tone === 'success' && (
        <span aria-hidden="true" className="mt-0.5 text-success [&>svg]:size-3.5">
          <CheckIcon />
        </span>
      )}
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}

/** "Choose file…" button that turns into a chip showing the picked file. */
export function FilePick({
  label,
  buttonLabel,
  file,
  detail,
  onPick,
  busy,
  icon,
}: {
  label: string;
  buttonLabel: string;
  file: { fileName: string } | null;
  detail?: string | null;
  onPick: () => void;
  busy: boolean;
  icon: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      {file ? (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-1 px-3 py-2">
          <span aria-hidden="true" className="text-success [&>svg]:size-4">
            <CheckIcon />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-mono text-[12.5px]">{file.fileName}</span>
            {detail && <span className="block truncate text-[11.5px] text-fg-muted">{detail}</span>}
          </span>
          <Button size="sm" variant="ghost" onClick={onPick} loading={busy}>
            Change
          </Button>
        </div>
      ) : (
        <Button
          variant="secondary"
          className="h-10 justify-start gap-2"
          onClick={onPick}
          loading={busy}
        >
          <span aria-hidden="true" className="text-fg-muted [&>svg]:size-4">
            {icon}
          </span>
          {buttonLabel}
        </Button>
      )}
    </div>
  );
}
