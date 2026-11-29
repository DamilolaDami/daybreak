import { useState } from 'react';
import { VendorNumberSchema } from '@daybreak/contracts';
import { Button, TextField } from '@daybreak/ui';
import { AppErrorClient, useSetVendorNumber } from '../../lib/ipc';

/**
 * Apple's vendor number is what unlocks sales reports. It isn't a secret; it
 * is stored on the App Store key so syncs and agents can use it.
 */
export function VendorNumberForm({
  credentialId,
  current,
  onDone,
  compact = false,
}: {
  credentialId: string;
  current: string | null;
  onDone?: () => void;
  compact?: boolean;
}) {
  const save = useSetVendorNumber();
  const [value, setValue] = useState(current ?? '');
  const [error, setError] = useState<string | null>(null);
  const trimmed = value.trim();
  const parsed = VendorNumberSchema.safeParse(trimmed);
  const invalid = trimmed && !parsed.success ? 'Digits only, e.g. 85123456' : null;

  return (
    <form
      className="flex flex-wrap items-end gap-x-3 gap-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!parsed.success) return;
        setError(null);
        save.mutate(
          { credentialId, vendorNumber: parsed.data },
          {
            onSuccess: () => onDone?.(),
            onError: (err) =>
              setError(err instanceof AppErrorClient ? err.message : 'Could not save it.'),
          },
        );
      }}
    >
      <div className={compact ? 'w-44' : 'w-56'}>
        <TextField
          label="Vendor number"
          {...(compact ? { hideLabel: true } : {})}
          inputMode="numeric"
          autoComplete="off"
          placeholder="e.g. 85123456"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error={invalid ?? error}
        />
      </div>
      <Button
        type="submit"
        variant="primary"
        loading={save.isPending}
        {...(parsed.success && trimmed !== current
          ? {}
          : { disabledReason: invalid ?? (trimmed ? 'Already saved' : 'Enter the vendor number') })}
      >
        {current ? 'Save' : 'Save and fetch sales'}
      </Button>
      {current && onDone && (
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      )}
      {!compact && (
        <p className="basis-full text-[12px] leading-4 text-fg-muted">
          Find it in App Store Connect → Payments and Financial Reports, under your name at the top
          left.
        </p>
      )}
    </form>
  );
}
