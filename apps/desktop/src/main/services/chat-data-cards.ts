import {
  ChatCardSchema,
  type ChatBlock,
  type ChatCard,
  type ReleaseImpact,
  type SalesSummary,
} from '@daybreak/contracts';

export function salesHistoryCard(appId: string, summary: SalesSummary): ChatCard {
  const observed = summary.totals.daysAvailable;
  const source = `${observed} of ${summary.days.length} saved daily reports · ${summary.days[0]?.date ?? '?'} – ${summary.days.at(-1)?.date ?? '?'}`;
  const days = summary.days.slice(-28);
  const blocks: ChatBlock[] = [
    {
      kind: 'metrics',
      source,
      items: [
        {
          label: 'First-time downloads',
          value: observed ? summary.totals.firstTimeDownloads : null,
          format: { kind: 'count' },
        },
        {
          label: 'Redownloads',
          value: observed ? summary.totals.redownloads : null,
          format: { kind: 'count' },
        },
        {
          label: 'Updates',
          value: observed ? summary.totals.updates : null,
          format: { kind: 'count' },
        },
      ],
    },
  ];
  if (days.length >= 2)
    blocks.push({
      kind: 'chart',
      title: `First-time downloads · latest ${days.length} days`,
      style: 'line',
      format: { kind: 'count' },
      source: 'Saved daily App Store reports. Gaps are missing or unpublished reports, not zero.',
      labels: days.map((day) => day.date),
      series: [
        {
          name: 'Downloads',
          values: days.map((day) =>
            day.status === 'available' ? (day.metrics?.firstTimeDownloads ?? null) : null,
          ),
        },
      ],
    });
  if (observed < summary.days.length)
    blocks.push({
      kind: 'callout',
      tone: 'warning',
      title: 'Incomplete reporting window',
      body: `${observed} of ${summary.days.length} days have reports. These are observed totals, not estimates for missing days.`,
    });
  if (summary.setup !== 'ready')
    blocks.push({
      kind: 'callout',
      tone: 'info',
      title: 'Sales setup needed',
      body: 'Open Sales to connect the store or complete its report settings.',
    });
  blocks.push({
    kind: 'details',
    title: 'About these figures',
    body: 'First-time downloads, redownloads and updates are different measures. Proceeds are estimates and currencies must stay separate. The chart shows at most the latest 28 days; the totals cover the full requested period.',
  });
  return ChatCardSchema.parse({
    id: `sales-${appId}-${summary.days.length}`,
    title: 'Sales & downloads',
    blocks,
    origin: 'tool',
    presentedAt: Date.now(),
    actions: [{ kind: 'open_app', appId, tab: 'sales', label: 'Open Sales' }],
    sources: [{ label: 'Synced App Store daily reports', detail: source }],
  });
}

export function releaseImpactCard(report: ReleaseImpact): ChatCard {
  const ready = report.status === 'ready';
  const measure = report.input.store === 'google_play' ? 'installs' : 'downloads';
  const source = `${report.before.from}–${report.before.to} vs ${report.after.from}–${report.after.to}. ${report.before.totals.daysAvailable}/${report.input.windowDays} before; ${report.after.totals.daysAvailable}/${report.input.windowDays} after reports.`;
  const blocks: ChatBlock[] = [
    {
      kind: 'metrics',
      source,
      items: [
        {
          label: `Before ${measure}`,
          value: report.before.totals.daysAvailable ? report.downloads.before : null,
          format: { kind: 'count' },
        },
        {
          label: `After ${measure}`,
          value: report.after.totals.daysAvailable ? report.downloads.after : null,
          format: { kind: 'count' },
        },
        {
          label: 'Change',
          value: report.downloads.change,
          format: { kind: 'count' },
          note: ready
            ? 'Descriptive comparison, not causal proof'
            : 'Withheld until both periods are complete',
        },
      ],
    },
  ];
  if (ready)
    blocks.push({
      kind: 'chart',
      title:
        report.input.store === 'google_play'
          ? 'Installs before and after'
          : 'First-time downloads before and after',
      style: 'bar',
      format: { kind: 'count' },
      source,
      labels: ['Before', 'After'],
      series: [
        {
          name: measure === 'installs' ? 'Installs' : 'Downloads',
          values: [report.downloads.before, report.downloads.after],
        },
      ],
    });
  else
    blocks.push({
      kind: 'callout',
      title: 'Comparison not ready',
      tone: 'warning',
      body: report.findings.join('\n\n'),
    });
  blocks.push({
    kind: 'table',
    title: 'Synced review evidence',
    columns: ['Period', 'Reviews', '1–2 stars'],
    rows: [
      ['Before', String(report.before.reviews.count), String(report.before.reviews.lowRated)],
      ['After', String(report.after.reviews.count), String(report.after.reviews.lowRated)],
    ],
    source: 'Synced reviews only; an incomplete sample that may include older versions.',
  });
  blocks.push({
    kind: 'callout',
    tone: 'info',
    title: 'Association is not causation',
    body: report.limitations.slice(0, 4).join('\n\n'),
  });
  return ChatCardSchema.parse({
    id: `impact-${report.input.appId}`,
    title: `Release impact · ${report.appName}`.slice(0, 120),
    description: `Release date supplied: ${report.input.releasedOn}${report.input.version ? ` · ${report.input.version}` : ''}`,
    blocks,
    origin: 'tool',
    presentedAt: Date.now(),
    actions: [
      { kind: 'open_app', appId: report.input.appId, tab: 'impact', label: 'Open Release impact' },
    ],
    sources: [{ label: 'Saved report comparison', detail: source }],
  });
}
