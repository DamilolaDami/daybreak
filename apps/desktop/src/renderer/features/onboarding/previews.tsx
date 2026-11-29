import { BugIcon, InboxIcon, PlanIcon, SunriseIcon } from '../../icons';

/**
 * What a morning looks like, as a labeled example (not the user's data), so
 * the first screen shows the product instead of describing it.
 */
const SAMPLE = [
  {
    icon: BugIcon,
    tone: 'text-danger',
    label: 'A crash is spiking in your app',
    note: '84 events today, usually 3',
  },
  {
    icon: InboxIcon,
    tone: 'text-accent',
    label: 'Answer 2 unhappy reviews',
    note: 'Replies already drafted',
  },
  {
    icon: PlanIcon,
    tone: 'text-success',
    label: 'Approve the 2.1 release plan',
    note: '6 steps, ready to submit',
  },
];

export function BriefPreview() {
  return (
    <figure
      className="onboarding-preview card relative overflow-hidden p-5"
      aria-label="Example morning brief"
    >
      <div className="flex items-center gap-2 text-xs text-fg-muted">
        <span aria-hidden="true" className="text-accent [&>svg]:size-3.5">
          <SunriseIcon />
        </span>
        <span className="font-medium">Tomorrow, 8:00</span>
        <span className="ml-auto rounded-sm text-[11px] font-medium tracking-[0.06em] uppercase">
          Example
        </span>
      </div>
      <p className="mt-2.5 text-[19px] leading-snug font-semibold tracking-[-0.015em]">
        Three things before coffee
      </p>
      <ol className="mt-4 flex flex-col gap-2">
        {SAMPLE.map(({ icon: Icon, tone, label, note }, i) => (
          <li key={label} className="flex items-center gap-3 rounded-lg bg-surface-1 px-3 py-2.5">
            <span className="w-3 text-[11px] font-semibold text-fg-muted tabular-nums">
              {i + 1}
            </span>
            <span aria-hidden="true" className={`${tone} [&>svg]:size-4`}>
              <Icon />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{label}</span>
              <span className="block truncate text-[12px] text-fg-muted">{note}</span>
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

/** The notification the brief step turns on, at the chosen hour. */
export function NotificationPreview({ hour, on }: { hour: number; on: boolean }) {
  const time = new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return (
    <figure
      aria-label="Example notification"
      className={`onboarding-notification ${on ? '' : 'opacity-45'}`}
    >
      <span aria-hidden="true" className="onboarding-notification-icon [&>svg]:size-4">
        <SunriseIcon />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="text-[12.5px] font-semibold">Daybreak</span>
          <span className="ml-auto text-[11px] text-fg-muted tabular-nums">{time}</span>
        </span>
        <span className="block text-[12.5px] font-medium">Three things before coffee</span>
        <span className="block text-[12px] text-fg-muted">
          {on
            ? 'Your morning brief is ready: 3 things for today.'
            : 'Notifications are off. The brief still waits on Today.'}
        </span>
      </span>
    </figure>
  );
}
