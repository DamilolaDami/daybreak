import { useState } from 'react';
import { DEFAULT_SETTINGS, type Input } from '@daybreak/contracts';
import { useAppInfo, useSettings, useUpdateSettings } from '../../lib/ipc';
import { Group, Row, Select, Switch } from './parts';

const minuteOptions = ([0, 5, 15, 30, 60, 180, 360] as const).map((value) => ({
  value,
  label:
    value === 0
      ? 'Off'
      : value < 60
        ? `Every ${value} minutes`
        : `Every ${value / 60} hour${value > 60 ? 's' : ''}`,
}));
const times = Array.from({ length: 48 }, (_, i) => ({
  value: i * 30,
  label: new Date(2000, 0, 1, Math.floor(i / 2), (i % 2) * 30).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }),
}));

export function BehaviorSettings() {
  const query = useSettings();
  const info = useAppInfo();
  const update = useUpdateSettings();
  const [error, setError] = useState<string | null>(null);
  const s = query.data ?? DEFAULT_SETTINGS;
  const save = (patch: Input<'settings.update'>) => {
    setError(null);
    update.mutate(patch, { onError: (err) => setError(err.message) });
  };
  if (query.isPending)
    return (
      <Group title="App behavior">
        <p role="status" className="px-4 py-3 text-sm text-fg-muted">
          Loading preferences…
        </p>
      </Group>
    );
  if (query.isError)
    return (
      <Group title="App behavior">
        <p role="alert" className="px-4 py-3 text-sm text-danger">
          {query.error.message}
        </p>
      </Group>
    );
  const busy = update.isPending;
  return (
    <>
      <Group
        title="Startup & windows"
        footer="Closing a window never approves or cancels a plan. Use Quit Daybreak to stop background work."
      >
        <Row
          label="Launch at login"
          description={
            info.data?.loginItemSupported
              ? 'Open Daybreak when you sign in to this computer.'
              : 'Available in the installed macOS or Windows app.'
          }
        >
          <Switch
            label="Launch Daybreak at login"
            checked={s.launchAtLogin}
            disabled={busy || !info.data?.loginItemSupported}
            onChange={(launchAtLogin) => save({ launchAtLogin })}
          />
        </Row>
        <Row
          label="When I close the window"
          description="Choose what the window’s close button does."
        >
          <Select
            label="Window close behavior"
            value={s.closeBehavior}
            disabled={busy}
            options={[
              { value: 'background', label: 'Keep running in background' },
              { value: 'minimize', label: 'Minimize window' },
              { value: 'quit', label: 'Quit Daybreak' },
            ]}
            onChange={(closeBehavior) => save({ closeBehavior })}
          />
        </Row>
      </Group>
      <Group
        title="Automatic sync"
        footer="Runs while Daybreak is open, including in the background. Off pauses future automatic syncs; work already queued can finish. Refresh actions remain available."
      >
        <Row label="Reviews">
          <Select
            label="Review sync frequency"
            value={s.reviewSyncMinutes}
            options={minuteOptions}
            disabled={busy}
            onChange={(v) => save({ reviewSyncMinutes: v })}
          />
        </Row>
        <Row label="App Store status" description="Build processing and App Review changes.">
          <Select
            label="App Store status sync frequency"
            value={s.storeSyncMinutes}
            options={minuteOptions}
            disabled={busy}
            onChange={(v) => save({ storeSyncMinutes: v })}
          />
        </Row>
        <Row label="Crashes">
          <Select
            label="Crash sync frequency"
            value={s.crashSyncMinutes}
            options={minuteOptions}
            disabled={busy}
            onChange={(v) => save({ crashSyncMinutes: v })}
          />
        </Row>
        <Row
          label="Sales & search reports"
          description="Apple publishes reports daily; recent days may still grow."
        >
          <Select
            label="Report sync frequency"
            value={s.reportSyncMinutes}
            options={[
              { value: 0, label: 'Off' },
              { value: 360, label: 'Every 6 hours' },
              { value: 720, label: 'Every 12 hours' },
              { value: 1440, label: 'Every day' },
            ]}
            disabled={busy}
            onChange={(v) => save({ reportSyncMinutes: v })}
          />
        </Row>
      </Group>
      <Group
        title="Quiet hours"
        footer="Uses this computer’s local time. Notifications and agent sounds stay silent; syncs, plans and Dock badges continue. Matching start and end times mute the whole day."
      >
        <Row label="Quiet hours" description="Mute alerts during the hours you choose.">
          <Switch
            label="Enable quiet hours"
            checked={s.quietHoursEnabled}
            disabled={busy}
            onChange={(quietHoursEnabled) => save({ quietHoursEnabled })}
          />
        </Row>
        <Row label="From">
          <Select
            label="Quiet hours start"
            value={s.quietHoursStart}
            options={times}
            disabled={busy || !s.quietHoursEnabled}
            onChange={(quietHoursStart) => save({ quietHoursStart })}
          />
        </Row>
        <Row label="Until">
          <Select
            label="Quiet hours end"
            value={s.quietHoursEnd}
            options={times}
            disabled={busy || !s.quietHoursEnabled}
            onChange={(quietHoursEnd) => save({ quietHoursEnd })}
          />
        </Row>
      </Group>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </>
  );
}
