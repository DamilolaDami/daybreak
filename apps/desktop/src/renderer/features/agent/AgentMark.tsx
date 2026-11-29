import type { AgentEngine } from '@daybreak/contracts';
import { cn } from '@daybreak/ui';

/**
 * The agents' own marks, bundled as inline SVG (as Mira does): no favicon is
 * fetched from the web, and CSP stays `img-src 'self' data:`.
 * Claude: the orange tile with its radiating mark. Codex: the OpenAI knot on
 * a white tile, so it reads on dark surfaces too.
 */
const SIZE = {
  xs: 'size-4 rounded-[4px]',
  sm: 'size-5 rounded-[5px]',
  md: 'size-8 rounded-[9px]',
} as const;

const CLAUDE_SPOKES: [number, number][] = [
  [52, 32],
  [45.6, 42.2],
  [42, 49.3],
  [29.9, 48.9],
  [22, 49.3],
  [16.4, 38.6],
  [12, 32],
  [18.4, 21.8],
  [22, 14.7],
  [34.1, 15.1],
  [42, 14.7],
  [47.6, 25.4],
];

const OPENAI_PATH =
  'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z';

export function AgentMark({
  engine,
  size = 'sm',
  status,
  className,
}: {
  engine: AgentEngine;
  size?: keyof typeof SIZE;
  /** Small corner dot: ready (green), unavailable (red), unknown (none). */
  status?: 'ready' | 'unavailable' | null;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={cn('relative inline-flex shrink-0', className)}>
      {engine === 'claude' ? (
        <svg viewBox="4 4 56 56" className={cn('block', SIZE[size])}>
          <rect x="4" y="4" width="56" height="56" fill="#D97757" />
          <g stroke="#fff" strokeWidth="5.5" strokeLinecap="round">
            {CLAUDE_SPOKES.map(([x, y]) => (
              <line key={`${x}-${y}`} x1="32" y1="32" x2={x} y2={y} />
            ))}
          </g>
        </svg>
      ) : (
        <span
          className={cn(
            'inline-grid place-items-center border border-black/10 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.15)]',
            SIZE[size],
          )}
        >
          <svg viewBox="0 0 24 24" className="size-[70%]">
            <path d={OPENAI_PATH} fill="#0d0d0d" />
          </svg>
        </span>
      )}
      {status && (
        <span
          className={cn(
            'absolute -right-0.5 -bottom-0.5 size-[7px] rounded-full ring-2 ring-card',
            status === 'ready' ? 'bg-success' : 'bg-danger',
          )}
        />
      )}
    </span>
  );
}
