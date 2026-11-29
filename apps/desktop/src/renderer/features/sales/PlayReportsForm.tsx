import { useState } from 'react';
import { PlayReportsBucketSchema } from '@daybreak/contracts';
import { Button, TextField } from '@daybreak/ui';
import { AppErrorClient, useSetPlayReports } from '../../lib/ipc';

/**
 * Google Play writes install reports to a Cloud Storage bucket the developer
 * account owns. Its name isn't a secret; it's saved on the Play key.
 */
export function PlayReportsForm({
  credentialId,
  current,
  onDone,
}: {
  credentialId: string;
  current: string | null;
  onDone?: () => void;
}) {
  const save = useSetPlayReports();
  const [value, setValue] = useState(current ? `gs://${current}` : '');
  const [error, setError] = useState<string | null>(null);
  const parsed = PlayReportsBucketSchema.safeParse(value);
  const invalid =
    value.trim() && !parsed.success ? 'Paste the gs://pubsite_prod_… URI from Play Console' : null;

  return (
    <form
      className="flex flex-wrap items-end gap-x-3 gap-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!parsed.success) return;
        setError(null);
        save.mutate(
          { credentialId, bucket: parsed.data },
          {
            onSuccess: () => onDone?.(),
            onError: (err) =>
              setError(err instanceof AppErrorClient ? err.message : 'Could not save it.'),
          },
        );
      }}
    >
      <div className="w-[min(380px,100%)]">
        <TextField
          label="Cloud Storage URI"
          autoComplete="off"
          spellCheck={false}
          placeholder="gs://pubsite_prod_rev_0123…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error={invalid ?? error}
        />
      </div>
      <Button
        type="submit"
        variant="primary"
        loading={save.isPending}
        {...(parsed.success && parsed.data !== current
          ? {}
          : { disabledReason: invalid ?? (value.trim() ? 'Already saved' : 'Paste the URI') })}
      >
        {current ? 'Save' : 'Save and fetch installs'}
      </Button>
      {current && onDone && (
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      )}
      <p className="basis-full text-[12px] leading-[1.5] text-fg-muted">
        Play Console → Download reports → Statistics → Copy Cloud Storage URI. The service account
        also needs “View app information and download bulk reports” in Users and permissions.
      </p>
    </form>
  );
}
