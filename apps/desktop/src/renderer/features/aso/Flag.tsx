import * as FLAGS from 'country-flag-icons/react/3x2';
import { cn } from '@daybreak/ui';

// Inline SVGs bundled with the app: no image requests, nothing for the CSP to allow.
// Built once here so rendering only looks one up.
const BY_CODE = new Map(
  Object.entries(FLAGS).map(([code, F]) => [
    code,
    <F key={code} focusable="false" className="block size-full" />,
  ]),
);

/** A country's flag, decorative (the name is always written next to it). */
export function Flag({ code, className }: { code: string | null; className?: string }) {
  const flag = code ? BY_CODE.get(code.toUpperCase()) : undefined;
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block h-3 w-[18px] shrink-0 overflow-hidden rounded-[2px]',
        flag ? 'ring-1 ring-fg/10' : 'bg-fg/10',
        className,
      )}
    >
      {flag}
    </span>
  );
}
