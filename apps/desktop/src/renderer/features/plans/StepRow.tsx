import { useId } from 'react';
import type { PlanStep } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { CheckIcon, CloseIcon } from '../../icons';

/** Planners write text changes as `before → after`, each quoted or `empty`. */
const DIFF = /^(empty|“[\s\S]*”) → (empty|“[\s\S]*”)$/;
const unquote = (t: string) => (t === 'empty' ? null : t.slice(1, -1));

function Detail({ text }: { text: string }) {
  const m = DIFF.exec(text);
  if (!m)
    return (
      <p className="mt-0.5 text-[12.5px] leading-5 [overflow-wrap:anywhere] text-fg-muted">
        {text}
      </p>
    );
  const before = unquote(m[1] ?? 'empty');
  const after = unquote(m[2] ?? 'empty');
  return (
    <div className="mt-1 flex flex-col gap-1 text-[12.5px] leading-5 [overflow-wrap:anywhere]">
      {before !== null && (
        <p className="text-fg-muted line-through decoration-fg/30">
          <span className="sr-only">Was: </span>
          {before}
        </p>
      )}
      <p className="text-fg/85">
        <span className="sr-only">{before === null ? 'New: ' : 'Becomes: '}</span>
        {after ?? <span className="text-fg-muted italic">Cleared</span>}
      </p>
    </div>
  );
}

/** Code edits: removed lines start with −, added lines with +. */
function CodeDiff({ text }: { text: string }) {
  return (
    <pre className="mt-1.5 max-h-80 overflow-auto rounded-md border border-border bg-surface-1 px-3 py-2 font-mono text-[12px] leading-5 whitespace-pre">
      {text.split('\n').map((line, i) => (
        <span
          key={i}
          className={cn(
            'block',
            line.startsWith('− ') && 'text-danger',
            line.startsWith('+ ') && 'text-success',
          )}
        >
          <span className="sr-only">
            {line.startsWith('− ') ? 'Removed: ' : line.startsWith('+ ') ? 'Added: ' : ''}
          </span>
          {line}
        </span>
      ))}
    </pre>
  );
}

/** One change. A draft's steps are tickable; after approval they show progress. */
export function StepRow({
  step: s,
  editable,
  first = true,
  last = true,
  onToggle,
  onSkipFailed,
}: {
  step: PlanStep;
  editable: boolean;
  /** Position in its group, so the timeline line starts and ends at the markers. */
  first?: boolean;
  last?: boolean;
  onToggle: () => void;
  /** Offered on a failed step so a retry can finish the rest of the plan. */
  onSkipFailed?: () => void;
}) {
  const id = useId();
  const err = (s.error as { message?: string } | undefined)?.message;
  return (
    <li
      className={cn(
        'relative flex items-start gap-4 px-5 py-4 not-last:border-b not-last:border-border',
        s.status === 'skipped' && editable && 'opacity-55',
        s.status === 'failed' && 'bg-danger/[0.03]',
      )}
    >
      {/* The timeline: one line through every marker in the group. */}
      {!(first && last) && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute left-[28px] w-px bg-border',
            first ? 'top-[26px]' : 'top-0',
            last ? 'h-[22px]' : 'bottom-0',
          )}
        />
      )}
      <span className="relative z-10 flex size-4 shrink-0 items-center justify-center rounded-full bg-card ring-4 ring-card mt-0.5">
        {editable ? (
          <input
            id={id}
            type="checkbox"
            checked={s.status !== 'skipped'}
            onChange={onToggle}
            className="size-4 accent-[var(--accent)]"
          />
        ) : (
          <StepIcon status={s.status} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-3">
          <label
            htmlFor={editable ? id : undefined}
            className="min-w-0 flex-1 text-[13.5px] leading-5 font-medium"
          >
            {s.title}
          </label>
          {s.destructive && (
            <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium whitespace-nowrap text-danger">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-danger" />
              Needs your confirmation
            </span>
          )}
        </div>
        {s.detail &&
          (s.kind === 'repo.file.edit' || s.kind === 'repo.file.create' ? (
            <CodeDiff text={s.detail} />
          ) : (
            <Detail text={s.detail} />
          ))}
        {err && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <p role="alert" className="min-w-0 flex-1 text-[12.5px] leading-5 text-danger">
              {err}
            </p>
            {onSkipFailed && s.status === 'failed' && (
              <Button
                size="sm"
                variant="secondary"
                tooltip="Leave this change out; Retry then applies the remaining steps"
                onClick={onSkipFailed}
              >
                Skip this step
              </Button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

export function StepIcon({ status }: { status: PlanStep['status'] }) {
  const label = {
    pending: 'Not started',
    running: 'Running',
    done: 'Done',
    failed: 'Failed',
    skipped: 'Skipped',
  }[status];
  if (status === 'running') {
    return (
      <span
        role="img"
        aria-label={label}
        className="size-4 shrink-0 animate-spin rounded-full border-2 border-fg/15 border-t-accent motion-reduce:animate-none"
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        'flex size-4 shrink-0 items-center justify-center rounded-full [&>svg]:size-2.5',
        status === 'done' && 'bg-success/15 text-success',
        status === 'failed' && 'bg-danger/15 text-danger',
        (status === 'pending' || status === 'skipped') && 'border border-fg/25 bg-card',
      )}
    >
      {status === 'done' ? <CheckIcon /> : status === 'failed' ? <CloseIcon /> : null}
    </span>
  );
}

/** Steps that need nothing: folded away, one quiet line each when opened. */
export function AlreadyInPlace({ steps }: { steps: PlanStep[] }) {
  if (steps.length === 0) return null;
  return (
    <details className="group rounded-2xl border border-dashed border-border px-5 py-3.5">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md text-[12.5px] font-medium text-fg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="text-success [&>svg]:size-3.5">
          <CheckIcon />
        </span>
        {steps.length} already in place
        <span className="ml-auto text-[12px] font-normal group-open:hidden">Show</span>
        <span className="ml-auto hidden text-[12px] font-normal group-open:inline">Hide</span>
      </summary>
      <ul className="mt-3 flex flex-col gap-2 pl-[22px]">
        {steps.map((s) => (
          <li key={s.id} className="text-[12.5px] leading-[1.45] text-fg-muted">
            {s.title}
          </li>
        ))}
      </ul>
    </details>
  );
}
