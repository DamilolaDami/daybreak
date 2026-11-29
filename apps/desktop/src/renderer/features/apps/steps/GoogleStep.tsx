import { useEffect, useState } from 'react';
import { Button, TextField } from '@daybreak/ui';
import { KeyIcon, PlayGlyph } from '../../../icons';
import { useCredentials } from '../../../lib/credentials';
import { AppErrorClient, call } from '../../../lib/ipc';
import type { WizardState } from '../wizard-state';
import { ChoiceCard, FilePick, HelpSteps, Notice } from './parts';

type Update = (fn: (s: WizardState) => WizardState) => void;
const errText = (e: unknown) =>
  e instanceof AppErrorClient ? e.message : 'Something went wrong. Try again.';

export function GoogleStep({ state, update }: { state: WizardState; update: Update }) {
  const saved = (useCredentials().data ?? []).filter((c) => c.kind === 'play');
  const g = state.google;
  const [busy, setBusy] = useState<'pick' | 'verify' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const setGoogle = (patch: Partial<WizardState['google']>) =>
    update((s) => ({ ...s, google: { ...s.google, ...patch } }));

  useEffect(() => {
    if (g.source === 'new' && !g.file && saved[0]) setGoogle({ source: saved[0].id });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on first load of saved accounts
  }, [saved.length]);

  const pkg = g.packageName.trim();
  const verified = Boolean(g.credentialId) && g.verifiedFor === pkg;

  async function pickFile() {
    setError(null);
    setBusy('pick');
    try {
      const f = await call('credentials.pickFile', { kind: 'play_json' });
      if (f)
        setGoogle({
          file: { stagingId: f.stagingId, fileName: f.fileName, clientEmail: f.clientEmail },
          verifiedFor: null,
        });
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }

  async function verify() {
    setError(null);
    setBusy('verify');
    try {
      if (g.source === 'new') {
        if (!g.file) return;
        const r = await call('credentials.connectPlay', {
          stagingId: g.file.stagingId,
          packageName: pkg,
        });
        // The staged file is consumed; from now on this is a saved account.
        setGoogle({
          source: r.credential.id,
          credentialId: r.credential.id,
          verifiedFor: pkg,
          file: null,
        });
      } else {
        await call('credentials.checkPlay', { credentialId: g.source, packageName: pkg });
        setGoogle({ credentialId: g.source, verifiedFor: pkg });
      }
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }

  const verifyBlocked = !pkg
    ? 'Enter the package name'
    : g.source === 'new' && !g.file
      ? 'Choose the service-account .json file'
      : undefined;

  return (
    <div className="flex flex-col gap-5">
      {saved.length > 0 && (
        <div role="radiogroup" aria-label="Service account" className="grid gap-2">
          {saved.map((c) => (
            <ChoiceCard
              key={c.id}
              role="radio"
              checked={g.source === c.id}
              onToggle={() => setGoogle({ source: c.id, credentialId: null, verifiedFor: null })}
              icon={<KeyIcon />}
              title={c.label}
              detail={c.detail}
            />
          ))}
          <ChoiceCard
            role="radio"
            checked={g.source === 'new'}
            onToggle={() => setGoogle({ source: 'new', credentialId: null, verifiedFor: null })}
            icon={<PlayGlyph />}
            title="Add a new service account"
            detail="For another developer account or project."
          />
        </div>
      )}

      {g.source === 'new' && (
        <FilePick
          label="Service-account key (.json)"
          buttonLabel="Choose service-account .json file"
          file={g.file}
          detail={g.file?.clientEmail ?? null}
          onPick={() => void pickFile()}
          busy={busy === 'pick'}
          icon={<KeyIcon />}
        />
      )}

      <div className="flex items-end gap-3">
        <TextField
          className="flex-1"
          label="Package name"
          required
          mono
          placeholder="com.example.app"
          value={g.packageName}
          onChange={(e) => setGoogle({ packageName: e.target.value })}
          hint="From Play Console, under the app name. Often the same as the iOS bundle ID."
          autoComplete="off"
          spellCheck={false}
        />
        <Button
          variant={verified ? 'secondary' : 'primary'}
          className="mb-[22px] h-9"
          loading={busy === 'verify'}
          {...(verifyBlocked ? { disabledReason: verifyBlocked } : {})}
          onClick={() => void verify()}
        >
          {verified ? 'Verify again' : 'Verify access'}
        </Button>
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      {verified && <Notice tone="success">Access confirmed for {pkg}.</Notice>}

      {g.source === 'new' && (
        <HelpSteps
          summary="How do I create a service account?"
          steps={[
            <>
              In Google Cloud Console, pick (or create) a project and enable the{' '}
              <b>Google Play Android Developer API</b>.
            </>,
            <>
              Under <b>IAM &amp; Admin → Service accounts</b>, create one named “Daybreak”, then{' '}
              <b>Keys → Add key → JSON</b>.
            </>,
            <>
              In Play Console, open <b>Users and permissions</b>, invite the service account’s
              email, and give it access to this app (view app info, reply to reviews, view financial
              data).
            </>,
            <>Access can take a few minutes to start working after the invite.</>,
          ]}
          link={{
            href: 'https://play.google.com/console/developers/users-and-permissions',
            label: 'Open Play Console users',
          }}
        />
      )}
    </div>
  );
}
