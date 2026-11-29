import { useState } from 'react';
import { SentryBaseUrlSchema, SentryTokenInputSchema } from '@daybreak/contracts';
import { Button, TextField } from '@daybreak/ui';
import { AppErrorClient, useConnectSentry } from '../../lib/ipc';
import { Select } from './parts';
import { ExternalLink, KEY_PAGES } from './ServiceMark';

const HOSTS = [
  { value: 'https://sentry.io', label: 'sentry.io (US)' },
  { value: 'https://de.sentry.io', label: 'sentry.io (EU)' },
  { value: 'custom', label: 'Self-hosted' },
];

/**
 * A string token, so the masked-field rules from ADR 0005 apply: never
 * autofilled, cleared as it's sent, never shown again or given to agents.
 */
export function SentryForm({ onDone }: { onDone: () => void }) {
  const connect = useConnectSentry();
  const [token, setToken] = useState('');
  const [host, setHost] = useState('https://sentry.io');
  const [custom, setCustom] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const baseUrl = SentryBaseUrlSchema.safeParse(host === 'custom' ? custom : host);
  const tokenOk = SentryTokenInputSchema.safeParse(token).success;
  const valid = tokenOk && baseUrl.success;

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
        if (!valid || !baseUrl.success) return;
        const secret = token;
        setToken('');
        setError(null);
        connect.mutate(
          { token: secret, baseUrl: baseUrl.data },
          {
            onSuccess: (r) =>
              setDone(
                `Connected ${r.credential.label.replace('Sentry · ', '')} with ${r.projects} project${
                  r.projects === 1 ? '' : 's'
                }. Link each app to its project in the app’s Crashes tab.`,
              ),
            onError: (err) =>
              setError(err instanceof AppErrorClient ? err.message : 'Could not connect.'),
          },
        );
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">
          Where
          <Select label="Sentry address" value={host} options={HOSTS} onChange={setHost} />
        </label>
        {host === 'custom' && (
          <div className="w-[min(260px,100%)]">
            <TextField
              label="Sentry URL"
              placeholder="https://sentry.example.com"
              value={custom}
              spellCheck={false}
              onChange={(e) => setCustom(e.target.value)}
              error={custom && !baseUrl.success ? 'Use an https:// address with no path' : null}
            />
          </div>
        )}
        <div className="w-[min(340px,100%)]">
          <TextField
            label="Sentry auth token"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="sntryu_…"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            error={
              error ?? (token && !tokenOk ? 'That doesn’t look like a Sentry auth token' : null)
            }
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          loading={connect.isPending}
          {...(valid ? {} : { disabledReason: 'Paste a Sentry auth token' })}
        >
          Verify and save
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
      <p className="text-[12px] leading-[1.5] text-fg-muted">
        <ExternalLink href={KEY_PAGES.sentry(baseUrl.success ? baseUrl.data : 'https://sentry.io')}>
          Create a personal token in Sentry
        </ExternalLink>{' '}
        with read access to Organization, Project and Issue &amp; Event. Daybreak checks it with
        Sentry, then encrypts it with macOS; it’s never shown again or given to agents.
      </p>
    </form>
  );
}
