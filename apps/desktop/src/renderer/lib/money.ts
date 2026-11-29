import type { Money } from '@daybreak/contracts';

/** Integer micros → "$12.40" in the currency's own symbol. Display only. */
export function formatMoney(m: Money, opts: { compact?: boolean } = {}): string {
  const value = m.micros / 1_000_000;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: m.currency,
      ...(opts.compact ? { notation: 'compact', maximumFractionDigits: 1 } : {}),
    }).format(value);
  } catch {
    return `${value.toFixed(2)} ${m.currency}`;
  }
}

/**
 * The currency with the most money first; currencies are never added together.
 * Apple lists every currency a free download happened in, so zero amounts are
 * dropped from display (the stored totals stay exact).
 */
export const byAmount = (list: Money[]) =>
  list.filter((m) => m.micros !== 0).sort((a, b) => b.micros - a.micros);

export const formatCount = (n: number) => new Intl.NumberFormat().format(n);
