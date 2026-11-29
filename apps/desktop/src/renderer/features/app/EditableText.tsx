import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton, Tip, cn } from '@daybreak/ui';
import { LockIcon, PencilIcon } from '../../icons';

/**
 * Listing text you can edit in place. Saving *stages* the change; nothing
 * reaches App Store Connect until the staged changes are approved as a plan.
 *
 * Controls sit right beside the text they belong to: the pencil shows on
 * hover or keyboard focus; a quiet lock explains when Apple doesn't allow it.
 */
export function EditableText({
  label,
  value,
  staged,
  limit,
  multiline = false,
  locked,
  onStage,
  display,
  heading,
  meta,
  emptyText = 'Nothing yet',
  className,
}: {
  label: string;
  value: string | null;
  staged: string | undefined;
  limit: number;
  multiline?: boolean;
  /** Why it can't be edited right now (Apple's rules), or undefined. */
  locked?: string | undefined;
  onStage: (v: string | undefined) => void;
  /** Custom rendering of the (staged or current) text. */
  display?: (text: string) => ReactNode;
  /** Section heading shown above the text; omit for inline text (name, subtitle). */
  heading?: string;
  /** Quiet text after the heading, e.g. "Version 2.0". */
  meta?: string;
  emptyText?: string;
  className?: string;
}) {
  const shown = staged ?? value ?? '';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(shown);
  const id = useId();
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      ref.current?.focus();
      ref.current?.select?.();
    }
  }, [editing]);

  const over = draft.length > limit;
  const save = () => {
    if (over) return;
    const v = draft.trim();
    onStage(v === (value ?? '').trim() ? undefined : v);
    setEditing(false);
  };
  const start = () => {
    setDraft(shown);
    setEditing(true);
  };

  const controls = (
    <span className="inline-flex shrink-0 items-center gap-1">
      {staged !== undefined && (
        <>
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-accent">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
            Edited
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-1.5 text-[12px]"
            onClick={() => onStage(undefined)}
          >
            Undo
          </Button>
        </>
      )}
      {locked ? (
        <Tip label={`${label} can’t be edited now`} hint={locked} align="start">
          <span
            tabIndex={0}
            className="inline-flex size-6 items-center justify-center rounded-md text-fg/30 outline-none focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-3"
          >
            <LockIcon />
            <span className="sr-only">{`${label} is locked. ${locked}`}</span>
          </span>
        </Tip>
      ) : (
        <IconButton
          label={`Edit ${label.toLowerCase()}`}
          size="sm"
          tipAlign="start"
          onClick={start}
          className="text-fg/35 transition-opacity group-hover/edit:text-fg focus-visible:text-fg"
        >
          <PencilIcon />
        </IconButton>
      )}
    </span>
  );

  if (editing) {
    const field = cn(
      'w-full rounded-xl border bg-card px-3.5 py-2.5 text-[14px] leading-[1.6] text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
      over ? 'border-danger' : 'border-border',
    );
    return (
      <div className={cn(heading && 'card px-4 py-4', className)}>
        {heading && <h2 className="mb-2 text-[17px] font-bold tracking-[-0.01em]">{heading}</h2>}
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        {multiline ? (
          <textarea
            id={id}
            ref={ref}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={Math.min(16, Math.max(3, draft.split('\n').length + 1))}
            className={cn(field, 'resize-y')}
            aria-describedby={`${id}-count`}
          />
        ) : (
          <input
            id={id}
            ref={ref}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            className={cn(field, 'h-10')}
            aria-describedby={`${id}-count`}
          />
        )}
        <div className="mt-2 flex items-center gap-2">
          <span
            id={`${id}-count`}
            className={cn(
              'text-[12px] tabular-nums',
              over ? 'font-medium text-danger' : 'text-fg-muted',
            )}
          >
            {draft.length} / {limit}
            {over && ' · too long for the App Store'}
          </span>
          <span className="ml-auto flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              {...(over ? { disabledReason: `Keep it within ${limit} characters` } : {})}
              onClick={save}
            >
              Done
            </Button>
          </span>
        </div>
      </div>
    );
  }

  const body = shown ? (
    display ? (
      display(shown)
    ) : (
      <p className="text-[14px] leading-[1.65] whitespace-pre-line text-fg/90">{shown}</p>
    )
  ) : (
    <p className="text-[14px] text-fg-muted">{emptyText}</p>
  );

  // Inline (name, subtitle): text and controls on one line.
  if (!heading) {
    return (
      <div className={cn('group/edit flex min-w-0 items-center gap-1.5', className)}>
        <div className={cn('min-w-0', staged !== undefined && 'border-l-2 border-accent pl-2.5')}>
          {body}
        </div>
        {/* Controls overlap vertically so they never push the next line down. */}
        <div className="-my-2">{controls}</div>
      </div>
    );
  }

  return (
    <div className={cn('card group/edit px-4 py-4', className)}>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-[17px] font-bold tracking-[-0.01em]">{heading}</h2>
        {meta && <span className="text-[13px] text-fg-muted">{meta}</span>}
        {controls}
      </div>
      <div className={cn(staged !== undefined && 'border-l-2 border-accent pl-3')}>{body}</div>
    </div>
  );
}
