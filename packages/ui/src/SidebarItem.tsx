import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from './cn';
import { Tip } from './Tip';

type NativeProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'title' | 'type' | 'children' | 'aria-current'
>;

export interface SidebarItemProps extends NativeProps {
  label: string;
  /** Leading icon or avatar. Rendered aria-hidden. */
  icon?: ReactNode;
  /** Trailing count ("12") or short status. Announced with the label. */
  badge?: ReactNode;
  /** Spoken form of the badge, e.g. "12 new reviews". */
  badgeLabel?: string;
  active?: boolean;
  /** Shown in the tooltip and exposed as aria-keyshortcuts ("⌘1" → "Meta+1"). */
  shortcut?: string;
  ref?: Ref<HTMLButtonElement>;
}

const toAriaShortcut = (s: string) =>
  s
    .replace('⌘', 'Meta+')
    .replace('⌥', 'Alt+')
    .replace('⇧', 'Shift+')
    .replace('⌃', 'Control+')
    .replace(/^Esc$/, 'Escape');

/**
 * A navigation row for the sidebar. Sits on macOS vibrancy, so it has no fill
 * of its own until hovered or active (a translucent wash, never an opaque
 * slab that would hide the material).
 */
export function SidebarItem({
  label,
  icon,
  badge,
  badgeLabel,
  active = false,
  shortcut,
  className,
  ...rest
}: SidebarItemProps) {
  const row = (
    <button
      {...rest}
      type="button"
      aria-current={active ? 'page' : undefined}
      aria-label={badgeLabel ? `${label}, ${badgeLabel}` : undefined}
      aria-keyshortcuts={shortcut ? toAriaShortcut(shortcut) : undefined}
      className={cn(
        'group flex h-8 w-full min-w-0 items-center gap-2.5 rounded-md px-2 text-[13px] outline-none',
        'transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        active
          ? 'sidebar-active font-medium text-fg'
          : 'text-fg/75 hover:bg-fg/[0.05] hover:text-fg',
        className,
      )}
    >
      {icon && (
        <span
          aria-hidden="true"
          className={cn(
            // 18px box: fits 16px icons and 18px app icons without clipping.
            'inline-flex size-[18px] shrink-0 items-center justify-center [&>svg]:size-4',
            active ? 'text-accent' : 'text-fg/60 group-hover:text-fg/80',
          )}
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      {badge !== undefined && badge !== null && (
        <span
          aria-hidden={badgeLabel ? true : undefined}
          className="shrink-0 text-[12px] tabular-nums text-fg/50"
        >
          {badge}
        </span>
      )}
    </button>
  );

  if (!shortcut) return row;
  return (
    <Tip
      label={label}
      shortcut={shortcut}
      side="bottom"
      align="start"
      describe={false}
      className="w-full"
    >
      {row}
    </Tip>
  );
}
