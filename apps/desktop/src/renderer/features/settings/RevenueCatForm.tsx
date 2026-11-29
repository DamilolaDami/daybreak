import { useState } from 'react';
import { RevenueCatKeyInputSchema } from '@daybreak/contracts';
import { Button, TextField } from '@daybreak/ui';
import { AppErrorClient, useConnectRevenueCat } from '../../lib/ipc';
import { ExternalLink, KEY_PAGES } from './ServiceMark';

/**
 * The one place a key is typed (ADR 0005): masked, never autofilled or
 * spell-checked, cleared the moment it's sent, and never shown again.
 */
export function RevenueCatForm({ onDone }: { onDone: () => void }) {
  const connect = useConnectRevenueCat();
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const valid = RevenueCatKeyInputSchema.safeParse(key).success;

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
        if (!valid) return;
        const secret = key;
        setKey('');
        setError(null);
        connect.mutate(secret, {
          onSuccess: (r) =>
            setDone(
              `Connected ${r.credential.label.replace('RevenueCat · ', '')}. ${
                r.linkedApps
                  ? `Linked to ${r.linkedApps} of your apps.`
                  : 'None of your apps match its bundle IDs yet.'
              }`,
            ),
          onError: (err) =>
            setError(err instanceof AppErrorClient ? err.message : 'Could not connect.'),
        });
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-[min(340px,100%)]">
          <TextField
            label="RevenueCat secret API key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="sk_…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            error={error ?? (key && !valid ? 'Secret keys start with sk_' : null)}
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          loading={connect.isPending}
          {...(valid ? {} : { disabledReason: 'Paste a secret key that starts with sk_' })}
        >
          Verify and save
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
      <p className="text-[12px] leading-[1.5] text-fg-muted">
        In <ExternalLink href={KEY_PAGES.revenuecat}>RevenueCat</ExternalLink>, open Project
        settings → API keys → New secret key (v2), with read access to project configuration and
        charts &amp; metrics (<ExternalLink href={KEY_PAGES.revenuecatDocs}>how</ExternalLink>).
        Daybreak checks it with RevenueCat, then encrypts it with macOS; it’s never shown again or
        given to agents.
      </p>
    </form>
  );
}
