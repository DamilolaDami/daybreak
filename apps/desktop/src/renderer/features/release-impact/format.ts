import type { ReleaseImpact } from '@daybreak/contracts';
import { formatCount } from '../../lib/money';

export const shortDate = (value: string, year = false) =>
  new Date(`${value}T12:00:00Z`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(year ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });

export const signed = (value: number) => `${value > 0 ? '+' : ''}${formatCount(value)}`;

export const percent = (basisPoints: number) =>
  `${basisPoints > 0 ? '+' : ''}${(basisPoints / 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;

/** "-30 (-30%)", or why there is no number yet. Never a percentage on a zero baseline. */
export function difference(value: ReleaseImpact['downloads']) {
  if (value.change === null) return 'Waiting for reports';
  return value.percentBasisPoints === null
    ? `${signed(value.change)} · no baseline`
    : `${signed(value.change)} (${percent(value.percentBasisPoints)})`;
}

export type Direction = 'up' | 'down' | 'flat' | 'none';
export const direction = (change: number | null): Direction =>
  change === null ? 'none' : change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
