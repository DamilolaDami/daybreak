import { useState } from 'react';
import { Button, TextField } from '@daybreak/ui';
import { AppErrorClient, call, useConnectAppleAds } from '../../lib/ipc';
import { ExternalLink, KEY_PAGES } from './ServiceMark';

const CLIENT = /^SEARCHADS\.[0-9a-z-]{8,64}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const errText = (e: unknown) => (e instanceof AppErrorClient ? e.message : 'Could not connect.');

/**
 * Apple Ads, for Apple's own search popularity (ADR 0027). The IDs aren't
 * secret, so they're typed; the private key is a file, picked with the
 * native dialog in main, so its contents never reach this screen.
 */
export function AppleAdsForm({ onDone }: { onDone: () => void }) {
  const connect = useConnectAppleAds();
  const [clientId, setClientId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [keyId, setKeyId] = useState('');
  const [file, setFile] = useState<{ stagingId: string; fileName: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const clientOk = CLIENT.test(clientId.trim());
  const teamOk = CLIENT.test(teamId.trim());
  const keyOk = UUID.test(keyId.trim());
  const missing = !clientOk
    ? 'Enter the client ID'
    : !teamOk
      ? 'Enter the team ID'
      : !keyOk
        ? 'Enter the key ID'
        : !file
          ? 'Choose the private key file'
          : null;

  async function pick() {
    setError(null);
    setPicking(true);
    try {
      const f = await call('credentials.pickFile', { kind: 'apple_ads_pem' });
      if (f) setFile({ stagingId: f.stagingId, fileName: f.fileName });
    } catch (e) {
      setError(errText(e));
    } finally {
      setPicking(false);
    }
  }

  if (done)
    return (
      <div role="status" className="flex items-center gap-3 text-[13px]">
        <span aria-hidden="true" className="size-2 rounded-full bg-success" />
        <span className="flex-1">{done}</span>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Done
        </Button>
      </div>
    );

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (missing || !file) return;
        setError(null);
        connect.mutate(
          {
            clientId: clientId.trim(),
            teamId: teamId.trim(),
            keyId: keyId.trim(),
            stagingId: file.stagingId,
          },
          {
            onSuccess: (r) =>
              setDone(
                `Connected ${r.account}. Search popularity now shows next to your tracked keywords.`,
              ),
            onError: (err) => {
              setError(errText(err));
              // A staged file is used once; pick it again after a failure.
              setFile(null);
            },
          },
        );
      }}
    >
      <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-3">
        <TextField
          label="Client ID"
          placeholder="SEARCHADS.aeb3ef5f-…"
          spellCheck={false}
          autoComplete="off"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          error={clientId && !clientOk ? 'Starts with SEARCHADS.' : null}
        />
        <TextField
          label="Team ID"
          placeholder="SEARCHADS.hgw3ef3p-…"
          spellCheck={false}
          autoComplete="off"
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          error={teamId && !teamOk ? 'Starts with SEARCHADS.' : null}
        />
        <TextField
          label="Key ID"
          placeholder="a273d0d3-4d9e-…"
          spellCheck={false}
          autoComplete="off"
          value={keyId}
          onChange={(e) => setKeyId(e.target.value)}
          error={keyId && !keyOk ? 'Key ID is a UUID' : null}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" loading={picking} onClick={() => void pick()}>
          {file ? 'Choose another key file' : 'Choose private key (.pem)'}
        </Button>
        {file && <span className="text-[12.5px] text-fg-muted">{file.fileName}</span>}
        <span className="flex-1" />
        <Button
          type="submit"
          variant="primary"
          loading={connect.isPending}
          {...(missing ? { disabledReason: missing } : {})}
        >
          Verify and save
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-[12.5px] text-danger">
          {error}
        </p>
      )}
      <p className="text-[12px] leading-[1.5] text-fg-muted">
        In <ExternalLink href={KEY_PAGES.appleAds}>Apple Ads</ExternalLink>, invite an API user,
        upload its public key under Account Settings → API, and copy the three IDs shown there.{' '}
        <ExternalLink href={KEY_PAGES.appleAdsDocs}>Apple’s steps</ExternalLink>. Daybreak only
        reads popularity; it never touches campaigns or spends money. The key is checked with Apple,
        then encrypted with macOS.
      </p>
    </form>
  );
}
