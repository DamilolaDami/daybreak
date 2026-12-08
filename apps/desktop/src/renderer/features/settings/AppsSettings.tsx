import { useRepoLink } from '../apps/repo-link-store';
import type { App } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { useApps } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { PlanAppIcon } from '../plans/plan-app';
import { Group, Mono, Page, Row, Status } from './parts';
import { AppMenu } from '../apps/AppMenu';
import { useAppMute } from '../apps/app-mute';

function stores(a: App) {
  const s = [];
  if (a.ascAppId) s.push('App Store');
  if (a.packageName) s.push('Google Play');
  return s;
}

export function AppsSettings() {
  const apps = useApps();
  const { openApp, openAddApp } = useUi();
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
                  <MutedNote appId={a.id} />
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
                      <>
                        No code folder linked ·{' '}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="-my-1 align-baseline"
                          onClick={() => useRepoLink.getState().open(a.id)}
                        >
                          Link code folder
                        </Button>
                      </>
                    )}
                  </span>
                </>
              }
            >
              <Button size="sm" variant="secondary" onClick={() => openApp(a.id)}>
                Open
              </Button>
              <AppMenu app={a} />
            </Row>
          );
        })}
      </Group>
    </Page>
  );
}

function MutedNote({ appId }: { appId: string }) {
  const { mutedUntil } = useAppMute(appId);
  if (!mutedUntil) return null;
  return (
    <span className="text-[12px] font-normal text-fg-muted">
      Muted until{' '}
      {new Date(mutedUntil).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
    </span>
  );
}
