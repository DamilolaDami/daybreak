import { useAppRemoval } from '../apps/remove-app-store';
import type { App } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { useApps, useBriefRules, useSetBriefRules } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { PlanAppIcon } from '../plans/plan-app';
import { Group, Mono, Page, Row, Status } from './parts';
import { TestCommandDialog } from './TestCommandDialog';
import { useCommandsDialog } from './commands-dialog-state';
import { useState } from 'react';

function stores(a: App) {
  const s = [];
  if (a.ascAppId) s.push('App Store');
  if (a.packageName) s.push('Google Play');
  return s;
}

export function AppsSettings() {
  const apps = useApps();
  const { openApp, openAddApp } = useUi();
  const rules = useBriefRules().data;
  const setRules = useSetBriefRules();
  const [testsFor, setTestsFor] = useState<App | null>(null);
  const openCommands = useCommandsDialog((s) => s.open);
  const mutedUntil = (id: string) =>
    rules?.mutedApps.find((m) => m.appId === id && m.until > Date.now())?.until ?? null;
  const mute = (id: string, until: number | null) =>
    setRules.mutate({
      mutedApps: [
        ...(rules?.mutedApps ?? []).filter((m) => m.appId !== id && m.until > Date.now()),
        ...(until ? [{ appId: id, until }] : []),
      ],
    });
  return (
    <Page
      title="Apps"
      description="The apps Daybreak watches, the stores they’re connected to, and the code folder agents may read."
    >
      <Group
        title="Connected apps"
        action={
          <Button size="sm" variant="secondary" onClick={() => openAddApp()}>
            Add app
          </Button>
        }
      >
        {apps.isError && <Row label="Couldn’t load apps" description={apps.error.message} />}
        {apps.isPending && <Row label="Loading…" />}
        {apps.data?.length === 0 && (
          <Row
            label="No apps yet"
            description="Connect an app from App Store Connect or Google Play."
          />
        )}
        {apps.data?.map((a) => {
          const connected = stores(a);
          return (
            <Row
              key={a.id}
              icon={<PlanAppIcon app={a} size={36} />}
              label={
                <span className="flex items-center gap-3">
                  {a.name}
                  {connected.length ? (
                    <Status tone="ok">{connected.join(' · ')}</Status>
                  ) : (
                    <Status tone="off">No store</Status>
                  )}
                </span>
              }
              description={
                <>
                  {[
                    a.bundleId,
                    a.packageName && a.packageName !== a.bundleId ? a.packageName : null,
                  ]
                    .filter(Boolean)
                    .map((id) => <Mono key={id}>{id}</Mono>)
                    .reduce<React.ReactNode[]>(
                      (acc, el, i) => (i ? [...acc, ' · ', el] : [el]),
                      [],
                    )}
                  <span className="block">
                    {a.repoPath ? (
                      <>
                        Code: <Mono>{a.repoPath}</Mono>
                      </>
                    ) : (
                      'No code folder linked'
                    )}
                  </span>
                </>
              }
            >
              {mutedUntil(a.id) ? (
                <Button
                  size="sm"
                  variant="secondary"
                  tooltip={`Muted until ${new Date(mutedUntil(a.id) ?? 0).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}`}
                  onClick={() => mute(a.id, null)}
                >
                  Unmute
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  tooltip="Leave it out of the brief and notifications for 7 days"
                  {...(rules ? {} : { disabledReason: 'Loading your brief settings' })}
                  onClick={() => mute(a.id, Date.now() + 7 * 86_400_000)}
                >
                  Mute for a week
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                tooltip="The command fix branches run before committing"
                {...(a.repoPath ? {} : { disabledReason: 'Link a code folder first' })}
                onClick={() => setTestsFor(a)}
              >
                Tests
              </Button>
              <Button
                size="sm"
                variant="ghost"
                tooltip="Choose which commands the agent can run in this app’s code"
                {...(a.repoPath ? {} : { disabledReason: 'Link a code folder first' })}
                onClick={() => openCommands(a)}
              >
                Commands
              </Button>
              <Button
                size="sm"
                variant="ghost"
                tooltip="Review removal of this app and its local data"
                onClick={() => useAppRemoval.getState().request(a)}
              >
                Remove
              </Button>
              <Button size="sm" variant="ghost" onClick={() => openApp(a.id)}>
                Open
              </Button>
            </Row>
          );
        })}
      </Group>
      {testsFor && <TestCommandDialog app={testsFor} onClose={() => setTestsFor(null)} />}
    </Page>
  );
}
