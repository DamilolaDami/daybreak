import { useState, type ReactNode } from 'react';
import { cn } from '@daybreak/ui';
import type { ReleaseImpact } from '@daybreak/contracts';
import { formatCount, formatMoney } from '../../lib/money';
import { Select } from '../settings/parts';
import { difference, direction, percent, signed, type Direction } from './format';

/**
 * Before → after for each measure. Changes appear only for complete windows;
 * currencies stay separate (one at a time) so money is never summed across them.
 */
export function ReleaseImpactMetrics({ report }: { report: ReleaseImpact }) {
  const [currency, setCurrency] = useState('');
  const money = report.proceeds.find((value) => value.currency === currency) ?? report.proceeds[0];
  const { before, after } = report;
  const count = (value: number, available: number) => (available === 0 ? '—' : formatCount(value));
  const tiles: TileProps[] = [
    {
      label: report.input.store === 'google_play' ? 'Installs' : 'First-time downloads',
      before: count(report.downloads.before, before.totals.daysAvailable),
      after: count(report.downloads.after, after.totals.daysAvailable),
      change: difference(report.downloads),
      dir: direction(report.downloads.change),
    },
  ];
  if (money)
    tiles.push({
      label: `Estimated proceeds · ${money.currency}`,
      before: before.totals.daysAvailable
        ? formatMoney({ currency: money.currency, micros: money.before })
        : '—',
      after: after.totals.daysAvailable
        ? formatMoney({ currency: money.currency, micros: money.after })
        : '—',
      change:
        money.change === null
          ? 'Waiting for complete reports'
          : `${money.change > 0 ? '+' : ''}${formatMoney({ currency: money.currency, micros: money.change })}${money.percentBasisPoints === null ? '' : ` (${percent(money.percentBasisPoints)})`}`,
      dir: direction(money.change),
      control:
        report.proceeds.length > 1 ? (
          <Select
            label="Proceeds currency"
            value={money.currency}
            options={report.proceeds.map((value) => ({
              value: value.currency,
              label: value.currency,
            }))}
            onChange={setCurrency}
          />
        ) : undefined,
    });
  if (report.updates)
    tiles.push({
      label: 'Updates',
      before: count(report.updates.before, before.totals.daysAvailable),
      after: count(report.updates.after, after.totals.daysAvailable),
      change: difference(report.updates),
      dir: direction(report.updates.change),
    });
  if (report.refunds)
    tiles.push({
      label: 'Refunds',
      before: count(report.refunds.before, before.totals.daysAvailable),
      after: count(report.refunds.after, after.totals.daysAvailable),
      change:
        report.refunds.change === null ? 'Waiting for reports' : signed(report.refunds.change),
      dir: direction(report.refunds.change),
      // More refunds is the bad direction.
      inverted: true,
    });
  return (
    <section aria-label="Before and after totals">
      <div className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @min-[920px]:grid-cols-4">
        {tiles.map((t) => (
          <Tile key={t.label} {...t} />
        ))}
      </div>
      <p className="mt-2 px-1 text-xs text-fg-muted">
        {report.status === 'ready'
          ? 'Totals from complete daily reports. Proceeds are estimates, not payouts.'
          : 'Totals count reported days only, not full-period estimates. Changes appear once both periods are complete.'}
      </p>
    </section>
  );
}

interface TileProps {
  label: string;
  before: string;
  after: string;
  change: string;
  dir: Direction;
  inverted?: boolean;
  control?: ReactNode;
}

function Tile({ label, before, after, change, dir, inverted = false, control }: TileProps) {
  const good = inverted ? dir === 'down' : dir === 'up';
  const bad = inverted ? dir === 'up' : dir === 'down';
  return (
    <div className="card flex min-w-0 flex-col p-4">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h4 className="truncate text-xs font-medium text-fg-muted">{label}</h4>
        {control}
      </div>
      <p className="mt-1 text-[24px] leading-8 font-semibold tracking-[-0.02em] tabular-nums">
        {after}
      </p>
      <p className="text-xs text-fg-muted tabular-nums">
        <span className="sr-only">After; </span>from {before} before
      </p>
      <p
        className={cn(
          'mt-3 flex items-center gap-1.5 border-t border-border pt-2.5 text-[12.5px] font-medium tabular-nums',
          good ? 'text-success' : bad ? 'text-danger' : 'text-fg-muted',
        )}
      >
        <span aria-hidden="true">
          {dir === 'up' ? '↑' : dir === 'down' ? '↓' : dir === 'flat' ? '→' : '…'}
        </span>
        {change}
      </p>
    </div>
  );
}
