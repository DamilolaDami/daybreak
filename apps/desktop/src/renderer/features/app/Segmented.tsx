import { Button, cn } from '@daybreak/ui';

/**
 * A pill track with one selected segment. The selected pill is fully round
 * and inset by the track's padding, so at either end its curve runs
 * parallel to the track's.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  disabledReason,
}: {
  label: string;
  options: { id: T; label: string }[];
  /** Null leaves every segment unselected, e.g. a question nobody has answered yet. */
  value: T | null;
  onChange: (v: T) => void;
  /** Locks the control and says why (focusable, per AGENTS.md §5.2). */
  disabledReason?: string | undefined;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex flex-wrap gap-0.5 rounded-full bg-fg/[0.06] p-[3px]"
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Button
            key={o.id}
            role="radio"
            aria-checked={on}
            variant="ghost"
            size="sm"
            {...(disabledReason ? { disabledReason } : {})}
            onClick={() => onChange(o.id)}
            className={cn(
              // `!` because Button's own rounded-md would otherwise win (cn doesn't merge).
              'h-7 rounded-full! px-3.5 text-[12.5px]',
              on
                ? 'bg-card! font-semibold text-fg! shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_0.5px_rgb(0_0_0/0.04)]'
                : 'text-fg-muted hover:bg-fg/[0.05]',
            )}
          >
            {o.label}
          </Button>
        );
      })}
    </div>
  );
}
