import type { SubscriptionMetric } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { AppErrorClient, useSubscriptionMetrics } from '../../lib/ipc';
import { formatCount } from '../../lib/money';
import { ago } from '../../lib/time';
import { useUi } from '../../lib/ui-store';

/** The order people look for; anything else RevenueCat sends follows. */
const ORDER = [
  'mrr',
  'active_subscriptions',
  'active_trials',
  'revenue',
  'new_customers',
  'active_users',
];

function format(m: SubscriptionMetric, currency: string) {
  if (m.unit === '$')
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: m.value >= 1000 ? 0 : 2,
    }).format(m.value);
  return formatCount(Math.round(m.value));
}

/** "P28D" → "last 28 days"; "P0D" (right now) gets no qualifier. */
function period(p: string | null) {
  const days = p ? /^P(\d+)D$/.exec(p)?.[1] : undefined;
  return days && days !== '0' ? `last ${days} days` : null;
}

/** MRR, subscribers and trials from RevenueCat, for the project this app is in. */
export function SubscriptionStrip({ appId }: { appId: string }) {
  const q = useSubscriptionMetrics(appId);
  const openSettings = useUi((s) => s.openSettings);
  const d = q.data;

  if (q.isPending) return null;
  if (q.isError)
    return (
      <p role="alert" className="text-[12.5px] text-danger">
        RevenueCat: {q.error instanceof AppErrorClient ? q.error.message : 'couldn’t load metrics.'}
      </p>
    );
  if (!d) return null;
  if (d.setup !== 'ready')
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-dashed border-border px-5 py-3.5 text-[13px]">
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-fg/30" />
        <span className="min-w-0 flex-1 text-fg-muted">
          {d.setup === 'no_key'
            ? 'Connect RevenueCat to see MRR, active subscriptions and trials here.'
            : 'This app’s bundle ID isn’t in your RevenueCat project.'}
        </span>
        <Button size="sm" variant="secondary" onClick={() => openSettings('keys')}>
          {d.setup === 'no_key' ? 'Connect RevenueCat' : 'Check keys'}
        </Button>
      </div>
    );

  const metrics = [...d.metrics]
    .sort((a, b) => {
      const ia = ORDER.indexOf(a.id);
      const ib = ORDER.indexOf(b.id);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    })
    .slice(0, 5);

  return (
    <section aria-label="Subscriptions from RevenueCat">
      <div className="mb-2 flex items-baseline gap-2 px-1">
        <h3 className="text-[13px] font-semibold">Subscriptions</h3>
        <span className="text-[12px] text-fg-muted">
          RevenueCat · {d.projectName} · whole project
          {d.fetchedAt ? ` · updated ${ago(d.fetchedAt)}` : ''}
        </span>
      </div>
      <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card @xl:grid-cols-3 @4xl:grid-cols-5">
        {metrics.map((m) => (
          <div
            key={m.id}
            className="flex min-w-0 flex-col gap-1 border-r border-b border-border px-5 py-3.5"
          >
            <dt className="truncate text-[12px] font-medium text-fg-muted">{m.name}</dt>
            <dd className="truncate text-[20px] leading-tight font-bold tracking-[-0.02em] tabular-nums">
              {format(m, d.currency)}
            </dd>
            {period(m.period) && (
              <dd className="text-[11.5px] text-fg-muted">{period(m.period)}</dd>
            )}
          </div>
        ))}
      </dl>
    </section>
  );
}
