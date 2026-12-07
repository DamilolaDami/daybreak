import type { App } from '@daybreak/contracts';
import { ActionMenu, type MenuAction } from '../app/ActionMenu';
import { useCommandsDialog } from '../settings/commands-dialog-state';
import { useAppMute } from './app-mute';
import { useAppRemoval } from './remove-app-store';

const day = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

/** Everything you set up for one app, from its settings row or its page. */
export function AppMenu({ app, size }: { app: App; size?: 'sm' | 'md' }) {
  const mute = useAppMute(app.id);
  const openCommands = useCommandsDialog((s) => s.open);
  const actions: MenuAction[] = [
    {
      label: 'Commands, tests and builds',
      detail: 'What the agent may run in this app’s code',
      ...(app.repoPath ? {} : { disabledReason: 'Link a code folder first' }),
      onSelect: () => openCommands(app),
    },
    mute.mutedUntil
      ? {
          label: 'Unmute',
          detail: `Muted until ${day(mute.mutedUntil)}`,
          onSelect: mute.unmute,
        }
      : {
          label: 'Mute for a week',
          detail: 'Leave it out of the brief and notifications',
          ...(mute.ready ? {} : { disabledReason: 'Loading your brief settings' }),
          onSelect: mute.muteForAWeek,
        },
    {
      label: `Remove ${app.name}…`,
      detail: 'Review what gets deleted first',
      danger: true,
      onSelect: () => useAppRemoval.getState().request(app),
    },
  ];
  return (
    <ActionMenu label={`More for ${app.name}`} actions={actions} {...(size ? { size } : {})} />
  );
}
