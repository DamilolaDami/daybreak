import type { Plan, PlanStep } from '@daybreak/contracts';
import { cn } from '@daybreak/ui';

/** A soft wash at the top of the plan, tinted by where it stands. */
export const HERO_WASH: Record<Plan['status'], string> = {
  draft: 'var(--accent)',
  approved: 'var(--info)',
  running: 'var(--info)',
  succeeded: 'var(--success)',
  partial: 'var(--danger)',
  failed: 'var(--danger)',
  discarded: 'var(--fg)',
};

const SEGMENT: Record<PlanStep['status'], string> = {
  done: 'bg-success',
  failed: 'bg-danger',
  running: 'bg-info animate-pulse motion-reduce:animate-none',
  pending: 'bg-fg/15',
  skipped: 'bg-fg/[0.07]',
};

/**
 * One segment per change, in order. A draft shows what will apply (accent)
 * versus what's unticked; after approval it shows each step's result.
 */
export function StepStrip({ steps, draft }: { steps: PlanStep[]; draft: boolean }) {
  if (steps.length === 0) return null;
  return (
    <div aria-hidden="true" className="flex h-1.5 gap-[3px]">
      {steps.map((s) => (
        <span
          key={s.id}
          className={cn(
            'min-w-1.5 flex-1 rounded-full',
            draft ? (s.status === 'skipped' ? 'bg-fg/[0.08]' : 'bg-accent/70') : SEGMENT[s.status],
          )}
        />
      ))}
    </div>
  );
}

export function Banner({
  tone,
  title,
  body,
}: {
  tone: 'success' | 'danger';
  title: string;
  body?: string;
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-3 rounded-2xl border px-5 py-4',
        tone === 'danger'
          ? 'border-danger/25 bg-danger/[0.05]'
          : 'border-success/25 bg-success/[0.06]',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-1.5 size-2 shrink-0 rounded-full',
          tone === 'success' ? 'bg-success' : 'bg-danger',
        )}
      />
      <div className="text-[13px] leading-5">
        <p className="font-medium">{title}</p>
        {body && <p className="mt-0.5 text-fg-muted">{body}</p>}
      </div>
    </div>
  );
}

export function groupBy<T>(items: T[], key: (t: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const it of items) m.set(key(it), [...(m.get(key(it)) ?? []), it]);
  return [...m.entries()];
}
