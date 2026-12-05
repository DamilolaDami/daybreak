import { BehaviorSettings } from './BehaviorSettings';
import { SoundSettings } from './SoundSettings';
import { useBriefRules, useSetBriefRules, useSettings, useUpdateSettings } from '../../lib/ipc';
import { Group, Kbd, Page, Row, Select, Switch } from './parts';

const SHORTCUTS: [string, string][] = [
  ['Search and run any action', '⌘K'],
  ['Today, Reviews, Crashes, Search & ASO', '⌘1 – ⌘4'],
  ['Add an app', '⌘N'],
  ['Fetch new reviews', '⌘R'],
  ['Show or hide the agent', '⌘J'],
  ['Show or hide the sidebar', '⌘\\'],
  ['Settings', '⌘,'],
  ['Leave settings', 'Esc'],
];

export function GeneralSettings() {
  const settings = useSettings().data;
  const update = useUpdateSettings();
  const rules = useBriefRules().data;
  const setRules = useSetBriefRules();
  const hours = Array.from({ length: 24 }, (_, h) => ({
    value: h,
    label: new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' }),
  }));
  return (
    <Page title="General" description="Your morning brief, notifications and keyboard shortcuts.">
      <Group
        title="Morning brief"
        footer="The brief is written from your synced data on this Mac; nothing is sent anywhere."
      >
        <Row label="Write it at" description="Each day, once Daybreak is running after this time.">
          <Select
            label="Brief time"
            value={rules?.hour ?? 8}
            options={hours}
            disabled={!rules}
            onChange={(hour) => setRules.mutate({ hour })}
          />
        </Row>
        <Row
          label="Draft replies overnight"
          description="After the brief, the agent drafts replies for its review tasks as plans you approve. Nothing is posted without you."
        >
          <Switch
            label="Draft replies after the brief"
            checked={rules?.prepareDrafts ?? true}
            disabled={!rules}
            onChange={(prepareDrafts) => setRules.mutate({ prepareDrafts })}
          />
        </Row>
        <Row
          label="Weekly recap"
          description="Friday afternoon: the week’s downloads, reviews and what you shipped."
        >
          <Switch
            label="Write a weekly recap on Fridays"
            checked={rules?.weeklyRecap ?? true}
            disabled={!rules}
            onChange={(weeklyRecap) => setRules.mutate({ weeklyRecap })}
          />
        </Row>
        <Row
          label="Show in the menu bar"
          description="The brief’s headline and top tasks, one click from anywhere."
        >
          <Switch
            label="Show the brief in the menu bar"
            checked={settings?.menuBarBrief ?? true}
            disabled={!settings}
            onChange={(v) => update.mutate({ menuBarBrief: v })}
          />
        </Row>
        <Row label="Notify me" description="A notification with the headline when it’s ready.">
          <Switch
            label="Notify when the brief is ready"
            checked={rules?.notify ?? true}
            disabled={!rules}
            onChange={(notify) => setRules.mutate({ notify })}
          />
        </Row>
        <Row
          label="Ignore very short reviews"
          description="Short reviews (“great”, “ok”) don’t count as needing a reply, in the brief or notifications."
        >
          <Select
            label="Ignore reviews shorter than"
            value={rules?.minReviewWords ?? 0}
            disabled={!rules}
            options={[
              { value: 0, label: 'Off' },
              { value: 3, label: 'Under 3 words' },
              { value: 5, label: 'Under 5 words' },
              { value: 10, label: 'Under 10 words' },
            ]}
            onChange={(minReviewWords) => setRules.mutate({ minReviewWords })}
          />
        </Row>
      </Group>

      <Group
        title="Notifications"
        footer="Shown only while Daybreak is in the background. The Dock icon counts plans that need you."
      >
        <Row label="New reviews" description="One notice per sync, leading with the lowest rating.">
          <Switch
            label="Notify about new reviews"
            checked={settings?.notifyReviews ?? true}
            disabled={!settings}
            onChange={(v) => update.mutate({ notifyReviews: v })}
          />
        </Row>
        <Row label="Crashes" description="When a crash spikes or a new one shows up in Sentry.">
          <Switch
            label="Notify about crashes"
            checked={settings?.notifyCrashes ?? true}
            disabled={!settings}
            onChange={(v) => update.mutate({ notifyCrashes: v })}
          />
        </Row>
        <Row
          label="App Store status"
          description="When a build finishes processing, and when App Review starts, approves or rejects a version."
        >
          <Switch
            label="Notify about App Store status"
            checked={settings?.notifyStore ?? true}
            disabled={!settings}
            onChange={(v) => update.mutate({ notifyStore: v })}
          />
        </Row>
        <Row label="Plans" description="When a plan finishes applying, or a step fails.">
          <Switch
            label="Notify when plans finish"
            checked={settings?.notifyPlans ?? true}
            disabled={!settings}
            onChange={(v) => update.mutate({ notifyPlans: v })}
          />
        </Row>
      </Group>

      <BehaviorSettings />
      <SoundSettings />

      <Group title="Keyboard shortcuts" footer="Every action is also in the command palette.">
        {SHORTCUTS.map(([label, keys]) => (
          <Row key={label} label={label}>
            <Kbd>{keys}</Kbd>
          </Row>
        ))}
      </Group>
    </Page>
  );
}
