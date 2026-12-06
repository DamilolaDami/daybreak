import { useId, useState } from 'react';
import {
  joinCommand,
  ReleaseBuildSchema,
  splitCommand,
  type BuildStore,
  type ReleaseBuild,
} from '@daybreak/contracts';
import { Button, TextField } from '@daybreak/ui';
import { AppErrorClient, useReleaseBuilds, useSetReleaseBuild } from '../../lib/ipc';
import { Mono, Select } from './parts';

const STORES: { store: BuildStore; name: string; to: string }[] = [
  { store: 'app_store', name: 'App Store', to: 'TestFlight' },
  { store: 'google_play', name: 'Google Play', to: 'the internal testing track' },
];
const TIMEOUTS = [15, 30, 45, 60, 90].map((m) => ({ value: m, label: `${m} minutes` }));
const message = (e: unknown) =>
  e instanceof AppErrorClient ? e.message : e ? 'Couldn’t save. Try again.' : null;

/**
 * How each store's build is made (ADR 0023). The agent can propose an upload
 * only once one is set; every upload is a plan the user approves.
 */
export function ReleaseBuilds({ appId }: { appId: string }) {
  const id = useId();
  const q = useReleaseBuilds(appId);
  const set = useSetReleaseBuild();
  const [editing, setEditing] = useState<{ store: BuildStore; build: ReleaseBuild | null } | null>(
    null,
  );
  return (
    <section aria-labelledby={`${id}-h`} className="flex flex-col gap-2">
      <div>
        <h3 id={`${id}-h`} className="text-[13px] font-semibold">
          Build and upload
        </h3>
        <p className="mt-0.5 text-[12px] leading-5 text-fg-muted">
          The agent can propose building the latest commit and uploading it for testers. Daybreak
          builds a clean copy, uploads with the store key it already has, and asks you first.
        </p>
      </div>
      {q.isPending ? (
        <p className="text-[13px] text-fg-muted">Loading…</p>
      ) : q.isError ? (
        <p role="alert" className="text-[13px] text-danger">
          Couldn’t load the build settings.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {STORES.map(({ store, name, to }) => {
            const build = q.data.builds[store];
            const suggested = q.data.suggestions.find((s) => s.store === store);
            return (
              <li key={store} className="flex flex-col gap-2 px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium">
                      {name} → {to}
                    </p>
                    <p className="truncate text-[12px] text-fg-muted">
                      {build ? (
                        <>
                          <Mono>{joinCommand(build.argv)}</Mono> · output {build.artifact}
                          {build.copyFiles.length ? ` · copies ${build.copyFiles.join(', ')}` : ''}
                        </>
                      ) : suggested ? (
                        <>
                          Not set · suggested <Mono>{joinCommand(suggested.build.argv)}</Mono> from{' '}
                          {suggested.source}
                        </>
                      ) : (
                        'Not set'
                      )}
                    </p>
                  </div>
                  {build ? (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditing({ store, build })}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        tooltip="The agent won’t be able to propose uploads to this store"
                        {...(set.isPending ? { disabledReason: 'Saving…' } : {})}
                        onClick={() => set.mutate({ appId, store, build: null })}
                      >
                        Remove
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setEditing({ store, build: suggested?.build ?? null })}
                    >
                      Set up
                    </Button>
                  )}
                </div>
                {editing?.store === store && (
                  <BuildForm
                    appId={appId}
                    store={store}
                    name={name}
                    initial={editing.build}
                    onDone={() => setEditing(null)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function BuildForm({
  appId,
  store,
  name,
  initial,
  onDone,
}: {
  appId: string;
  store: BuildStore;
  name: string;
  initial: ReleaseBuild | null;
  onDone(): void;
}) {
  const set = useSetReleaseBuild();
  const [command, setCommand] = useState(initial ? joinCommand(initial.argv) : '');
  const [cwd, setCwd] = useState(initial?.cwd ?? '');
  const [artifact, setArtifact] = useState(initial?.artifact ?? '');
  const [copy, setCopy] = useState(initial?.copyFiles.join(', ') ?? '');
  const [timeout, setTimeoutMinutes] = useState(initial?.timeoutMinutes ?? 45);
  const [touched, setTouched] = useState(false);
  const parsed = ReleaseBuildSchema.safeParse({
    argv: splitCommand(command),
    cwd: cwd.trim(),
    timeoutMinutes: timeout,
    artifact,
    copyFiles: copy
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  });
  const issue = (field: string) =>
    touched && !parsed.success
      ? (parsed.error.issues.find((i) => i.path[0] === field)?.message ?? null)
      : null;
  return (
    <form
      aria-label={`${name} build`}
      className="flex flex-col gap-3 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (parsed.success) set.mutate({ appId, store, build: parsed.data }, { onSuccess: onDone });
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Build command"
          mono
          value={command}
          placeholder={
            store === 'app_store' ? 'flutter build ipa --release' : './gradlew bundleRelease'
          }
          hint="Runs directly, not in a shell."
          error={issue('argv')}
          onChange={(e) => setCommand(e.target.value)}
          onBlur={() => setTouched(true)}
        />
        <TextField
          label="Run in folder"
          mono
          value={cwd}
          placeholder="The repo root"
          error={issue('cwd')}
          onChange={(e) => setCwd(e.target.value)}
        />
        <TextField
          label="Build output"
          mono
          value={artifact}
          placeholder={store === 'app_store' ? 'build/ios/ipa' : 'app/build/outputs/bundle/release'}
          hint={`The ${store === 'app_store' ? '.ipa' : '.aab'} or its folder.`}
          error={issue('artifact')}
          onChange={(e) => setArtifact(e.target.value)}
          onBlur={() => setTouched(true)}
        />
        <TextField
          label="Files to copy in"
          mono
          value={copy}
          placeholder="android/key.properties"
          hint="Ignored files the build needs, comma-separated. Deleted after."
          error={issue('copyFiles')}
          onChange={(e) => setCopy(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Select
          label="Stop the build after"
          value={timeout}
          options={TIMEOUTS}
          onChange={setTimeoutMinutes}
        />
        <span className="flex-1" />
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="secondary" loading={set.isPending}>
          Save build
        </Button>
      </div>
      {set.error && (
        <p role="alert" className="text-[13px] text-danger">
          {message(set.error)}
        </p>
      )}
    </form>
  );
}
