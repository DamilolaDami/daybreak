import { ConnectionBanner } from '../activity/ConnectionBanner';
import { useState, type ReactNode } from 'react';
import { Button } from '@daybreak/ui';
import type { App, CrashOverview } from '@daybreak/contracts';
import {
  AppErrorClient,
  useApps,
  useCrashOverview,
  useLinkSentry,
  useSentryProjects,
  useSyncCrashes,
} from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { ago } from '../../lib/time';
import { Select } from '../settings/parts';
import { CrashRow } from './CrashRow';

/** Every app's new and spiking Sentry issues in one place, most urgent first. */
export function CrashesView() {
  const overview = useCrashOverview();
  const apps = useApps().data ?? [];
  const appId = useUi((s) => s.crashesAppId);
  const openCrashes = useUi((s) => s.openCrashes);
  const sync = useSyncCrashes();
  const unlink = useLinkSentry();
  const data = overview.data;
  const linkedApps = apps.filter((a) => data?.linked.some((l) => l.appId === a.id));
  return (
    <div className="@container w-full">
      <div className="flex w-full max-w-[1080px] flex-col gap-5 px-8 pt-7 pb-14">
        <ConnectionBanner sources={['crashes']} inline />
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-bold tracking-[-0.02em]">Crashes</h1>
            <p className="mt-1 text-[13px] leading-5 text-fg-muted">
              New and spiking crashes from Sentry, with the release they started in.
            </p>
          </div>
          {data?.setup === 'ready' && (
            <div className="flex flex-wrap items-center gap-3">
              {linkedApps.length > 1 && (
                <Select<string>
                  label="Show crashes for"
                  value={appId ?? ''}
                  options={[
                    { value: '', label: 'All apps' },
                    ...linkedApps.map((a) => ({ value: a.id, label: a.name })),
                  ]}
                  onChange={(v) => openCrashes(v || null)}
                />
              )}
              {appId && (
                <Button
                  variant="ghost"
                  tooltip="Stop showing this app’s crashes; you can link another project"
                  loading={unlink.isPending}
                  onClick={() =>
                    unlink.mutate({ appId, project: null }, { onSuccess: () => openCrashes(null) })
                  }
                >
                  Unlink app
                </Button>
              )}
              {data.lastSyncedAt !== null && (
                <span className="text-xs text-fg-muted">Checked {ago(data.lastSyncedAt)}</span>
              )}
              <Button
                tooltip="Fetch the latest issues from Sentry"
                loading={sync.isPending}
                onClick={() => sync.mutate(undefined)}
              >
                Refresh
              </Button>
            </div>
          )}
        </header>
        {overview.isPending && (
          <div
            className="skeleton h-[240px] rounded-xl"
            role="status"
            aria-label="Loading crashes"
          />
        )}
        {overview.isError && (
          <div role="alert" className="card flex items-center justify-between gap-3 p-5">
            <p className="text-sm text-danger">Couldn’t load crashes. Try again.</p>
            <Button onClick={() => void overview.refetch()}>Try again</Button>
          </div>
        )}
        {data && <Body data={data} apps={apps} appId={appId} />}
      </div>
    </div>
  );
}

function Body({ data, apps, appId }: { data: CrashOverview; apps: App[]; appId: string | null }) {
  const openSettings = useUi((s) => s.openSettings);
  const byId = new Map(apps.map((a) => [a.id, a]));
  if (data.setup === 'no_key')
    return (
      <Notice
        text="Connect Sentry to see crashes here and in your morning brief. Daybreak only reads from Sentry."
        action={
          <Button variant="primary" onClick={() => openSettings('keys')}>
            Connect Sentry
          </Button>
        }
      />
    );
  const issues = data.issues.filter((i) => (appId ? i.appId === appId : true) && byId.has(i.appId));
  const unlinked = data.unlinked.flatMap((id) => byId.get(id) ?? []);
  return (
    <>
      {data.lastError && (
        <p role="alert" className="card px-4 py-3 text-[13px] text-danger">
          The last Sentry sync didn’t finish: {data.lastError}
        </p>
      )}
      {data.setup === 'ready' &&
        (issues.length === 0 ? (
          <Notice
            text={
              data.lastSyncedAt === null
                ? 'Fetching issues from Sentry…'
                : 'No unresolved crashes. Nice.'
            }
          />
        ) : (
          <>
            <Summary issues={issues} />
            <ol
              aria-label="Unresolved crashes"
              className="card divide-y divide-border overflow-hidden"
            >
              {issues.slice(0, 100).map((issue) => {
                const app = byId.get(issue.appId);
                return app ? (
                  <CrashRow key={issue.id} issue={issue} app={app} showApp={!appId} />
                ) : null;
              })}
            </ol>
          </>
        ))}
      {unlinked.length > 0 && <LinkApps apps={unlinked} first={data.setup !== 'ready'} />}
    </>
  );
}

function Summary({ issues }: { issues: CrashOverview['issues'] }) {
  const spikes = issues.filter((i) => i.signal === 'spike').length;
  const fresh = issues.filter((i) => i.signal === 'new').length;
  const today = issues.reduce((n, i) => n + i.events24h, 0);
  const stats = [
    { label: 'Spiking', value: spikes, tone: spikes ? 'text-danger' : '' },
    { label: 'New today', value: fresh, tone: fresh ? 'text-accent' : '' },
    { label: 'Events today', value: today, tone: '' },
    { label: 'Unresolved', value: issues.length, tone: '' },
  ];
  return (
    <dl className="card grid grid-cols-4 divide-x divide-border max-[640px]:grid-cols-2 max-[640px]:divide-x-0">
      {stats.map((t) => (
        <div key={t.label} className="px-5 py-3.5">
          <dt className="text-[12px] text-fg-muted">{t.label}</dt>
          <dd
            className={`mt-0.5 text-[20px] leading-7 font-semibold tracking-[-0.02em] tabular-nums ${t.tone}`}
          >
            {t.value.toLocaleString()}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Apps without a Sentry project: pick one for each. */
function LinkApps({ apps, first }: { apps: App[]; first: boolean }) {
  const projects = useSentryProjects(true);
  const link = useLinkSentry();
  const [choice, setChoice] = useState<Record<string, string>>({});
  const options = (projects.data ?? []).map((p) => ({
    value: `${p.org}/${p.id}`,
    label: `${p.orgName} / ${p.name}${p.platform ? ` · ${p.platform}` : ''}`,
  }));
  return (
    <section aria-labelledby="link-apps" className="card flex flex-col gap-1 p-5">
      <h2 id="link-apps" className="text-[13px] font-semibold">
        {first ? 'Which Sentry project is each app?' : 'Apps not linked to Sentry'}
      </h2>
      <p className="text-xs text-fg-muted">
        Link an app to its project to see its crashes. Leave the rest unlinked.
      </p>
      {projects.isPending ? (
        <p className="mt-2 text-[13px] text-fg-muted" role="status">
          Reading your Sentry projects…
        </p>
      ) : projects.isError ? (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {projects.error instanceof AppErrorClient
            ? projects.error.message
            : 'Couldn’t read projects.'}
        </p>
      ) : (
        <ul className="mt-2 flex flex-col divide-y divide-border">
          {apps.map((app) => {
            const picked = (projects.data ?? []).find((p) => `${p.org}/${p.id}` === choice[app.id]);
            return (
              <li key={app.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{app.name}</span>
                <Select<string>
                  label={`Sentry project for ${app.name}`}
                  value={choice[app.id] ?? ''}
                  options={[{ value: '', label: 'Choose a project…' }, ...options]}
                  onChange={(v) => setChoice((c) => ({ ...c, [app.id]: v }))}
                />
                <Button
                  size="sm"
                  variant="primary"
                  loading={link.isPending && link.variables.appId === app.id}
                  {...(picked ? {} : { disabledReason: 'Choose a project first' })}
                  onClick={() =>
                    picked &&
                    link.mutate({
                      appId: app.id,
                      project: {
                        org: picked.org,
                        id: picked.id,
                        slug: picked.slug,
                        name: picked.name,
                      },
                    })
                  }
                >
                  Link
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {link.isError && (
        <p role="alert" className="text-[13px] text-danger">
          {link.error instanceof AppErrorClient ? link.error.message : 'Couldn’t link the project.'}
        </p>
      )}
    </section>
  );
}

function Notice({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-wrap items-center gap-3 px-5 py-4">
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-fg-muted/60" />
      <p className="min-w-0 flex-1 text-[13px] leading-5">{text}</p>
      {action}
    </div>
  );
}
