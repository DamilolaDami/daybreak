import type { ChatFormat } from '@daybreak/contracts';
import { formatCount, formatMoney } from '../../../lib/money';

export function formatChatValue(value: number | null, format: ChatFormat): string {
  if (value === null) return 'No data';
  if (format.kind === 'money') return formatMoney({ currency: format.currency, micros: value });
  if (format.kind === 'percent')
    return `${(value / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
  return formatCount(value);
}
