import { useEffect, useId, useState } from 'react';
import { Button, TextField, cn } from '@daybreak/ui';
import { AppleGlyph, KeyIcon, SearchIcon } from '../../../icons';
import { useCredentials } from '../../../lib/credentials';
import { AppErrorClient, call } from '../../../lib/ipc';
import type { WizardState } from '../wizard-state';
import { ChoiceCard, FilePick, HelpSteps, Notice } from './parts';

type Update = (fn: (s: WizardState) => WizardState) => void;

const errText = (e: unknown) =>
  e instanceof AppErrorClient ? e.message : 'Something went wrong. Try again.';

export function AppleStep({ state, update }: { state: WizardState; update: Update }) {
  const saved = (useCredentials().data ?? []).filter((c) => c.kind === 'asc');
  const a = state.apple;
  const [busy, setBusy] = useState<'pick' | 'connect' | 'load' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const setApple = (patch: Partial<WizardState['apple']>) =>
    update((s) => ({ ...s, apple: { ...s.apple, ...patch } }));

  // Load apps for a prefilled saved key, or default to the first saved key.
  useEffect(() => {
    if (a.credentialId || a.file) return;
    if (a.source !== 'new') void chooseSaved(a.source, a.appId);
    else if (saved[0]) void chooseSaved(saved[0].id, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on first load of saved keys
  }, [saved.length]);

  async function chooseSaved(credentialId: string, preferredAppId: string | null) {
    setError(null);
    setApple({ source: credentialId, credentialId: null, apps: null, appId: null });
    setBusy('load');
    try {
      const { apps } = await call('credentials.ascApps', { credentialId });
      const preferred = apps.find((x) => x.id === preferredAppId)?.id;
      setApple({
        source: credentialId,
        credentialId,
        apps,
        appId: preferred ?? (apps.length === 1 ? (apps[0]?.id ?? null) : null),
      });
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }

  async function pickFile() {
    setError(null);
    setBusy('pick');
    try {
      const f = await call('credentials.pickFile', { kind: 'asc_p8' });
      if (f)
        setApple({
          file: { stagingId: f.stagingId, fileName: f.fileName },
          keyId: a.keyId || (f.keyId ?? ''),
        });
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }

  async function connect() {
    if (!a.file) return;
    setError(null);
    setBusy('connect');
    try {
      const r = await call('credentials.connectAsc', {
        issuerId: a.issuerId,
        keyId: a.keyId,
        stagingId: a.file.stagingId,
      });
      setApple({
        credentialId: r.credential.id,
        apps: r.apps,
        appId: r.apps.length === 1 ? (r.apps[0]?.id ?? null) : null,
      });
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }

  const connectBlocked = !a.issuerId.trim()
    ? 'Enter the Issuer ID'
    : !a.keyId.trim()
      ? 'Enter the Key ID'
      : !a.file
        ? 'Choose the .p8 key file'
        : undefined;

  return (
    <div className="flex flex-col gap-5">
      {saved.length > 0 && (
        <div role="radiogroup" aria-label="App Store Connect key" className="grid gap-2">
          {saved.map((c) => (
            <ChoiceCard
              key={c.id}
              role="radio"
              checked={a.source === c.id}
              onToggle={() => void chooseSaved(c.id, null)}
              icon={<KeyIcon />}
              title={c.label}
              detail={c.detail}
            />
          ))}
          <ChoiceCard
            role="radio"
            checked={a.source === 'new'}
            onToggle={() =>
              setApple({ source: 'new', credentialId: null, apps: null, appId: null })
            }
            icon={<AppleGlyph />}
            title="Add a new key"
            detail="For another team, or a key with different access."
          />
        </div>
      )}

      {a.source === 'new' && !a.credentialId && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <TextField
              label="Issuer ID"
              required
              mono
              placeholder="69a6de7f-xxxx-xxxx-xxxx-5b8c7c11a4d1"
              value={a.issuerId}
              onChange={(e) => setApple({ issuerId: e.target.value })}
              hint="Shown above the keys table."
              autoComplete="off"
              spellCheck={false}
            />
            <TextField
              label="Key ID"
              required
              mono
              placeholder="2X9R4HXF34"
              value={a.keyId}
              onChange={(e) => setApple({ keyId: e.target.value.toUpperCase() })}
              hint="Filled in from the file name when it can be."
              autoComplete="off"
              spellCheck={false}
              maxLength={10}
            />
          </div>
          <FilePick
            label="Private key (.p8)"
            buttonLabel="Choose AuthKey_….p8 file"
            file={a.file}
            detail="Read and encrypted by Daybreak; it never appears in this window."
            onPick={() => void pickFile()}
            busy={busy === 'pick'}
            icon={<KeyIcon />}
          />
          <div className="flex justify-end">
            <Button
              variant="primary"
              loading={busy === 'connect'}
              {...(connectBlocked ? { disabledReason: connectBlocked } : {})}
              onClick={() => void connect()}
            >
              Connect and find apps
            </Button>
          </div>
          <HelpSteps
            summary="Where do I find these?"
            steps={[
              <>
                In App Store Connect, open{' '}
                <b>Users and Access → Integrations → App Store Connect API</b>.
              </>,
              <>
                Under <b>Team Keys</b>, click <b>+</b>, name it “Daybreak”, and choose the{' '}
                <b>App Manager</b> role.
              </>,
              <>
                Download the key. Apple lets you download it <b>only once</b>, so keep the file
                safe.
              </>,
              <>
                Copy the <b>Issuer ID</b> (above the table) and the key’s <b>Key ID</b>.
              </>,
            ]}
            link={{
              href: 'https://appstoreconnect.apple.com/access/integrations/api',
              label: 'Open App Store Connect',
            }}
          />
        </div>
      )}

      {error && <Notice tone="error">{error}</Notice>}
      {busy === 'load' && <Notice tone="info">Loading apps from App Store Connect…</Notice>}

      {a.apps && <AscAppList state={state} setApple={setApple} />}
    </div>
  );
}

function AscAppList({
  state,
  setApple,
}: {
  state: WizardState;
  setApple: (p: Partial<WizardState['apple']>) => void;
}) {
  const [q, setQ] = useState('');
  const listId = useId();
  const apps = state.apple.apps ?? [];
  const shown = apps.filter((a) =>
    `${a.name} ${a.bundleId}`.toLowerCase().includes(q.trim().toLowerCase()),
  );

  if (apps.length === 0) {
    return (
      <Notice tone="info">
        This key works, but it can’t see any apps yet. Create the app in App Store Connect first, or
        give the key access to it.
      </Notice>
    );
  }
  return (
    <div className="flex flex-col gap-2.5">
      <Notice tone="success">
        Connected. {apps.length} app{apps.length === 1 ? '' : 's'} found. Choose the one to add.
      </Notice>
      {apps.length > 6 && (
        <TextField
          label="Search apps"
          placeholder="Name or bundle ID"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          trailing={
            <span className="text-fg-muted [&>svg]:size-3.5">
              <SearchIcon />
            </span>
          }
          aria-controls={listId}
        />
      )}
      <div
        id={listId}
        role="radiogroup"
        aria-label="App"
        className="relative card max-h-64 overflow-y-auto p-1"
      >
        {shown.map((app) => {
          const checked = state.apple.appId === app.id;
          return (
            <Button
              key={app.id}
              role="radio"
              aria-checked={checked}
              variant="ghost"
              onClick={() => setApple({ appId: app.id })}
              className={cn(
                'h-auto w-full justify-start gap-3 rounded-lg px-3 py-2 text-left font-normal text-fg',
                checked && 'bg-accent/10 hover:bg-accent/10',
              )}
            >
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-[13px] font-semibold"
              >
                {app.name.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{app.name}</span>
                <span className="block truncate font-mono text-[11.5px] text-fg-muted">
                  {app.bundleId}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'size-[18px] shrink-0 rounded-full border',
                  checked ? 'border-[5px] border-accent' : 'border-fg/25',
                )}
              />
            </Button>
          );
        })}
        {shown.length === 0 && (
          <p className="px-3 py-4 text-[12.5px] text-fg-muted">No apps match “{q}”.</p>
        )}
      </div>
    </div>
  );
}
