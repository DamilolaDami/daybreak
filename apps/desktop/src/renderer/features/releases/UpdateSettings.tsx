import { Button } from '@daybreak/ui';
import { useCheckUpdates, useDownloadUpdate, useUpdateStatus } from '../../lib/ipc';
import { Row } from '../settings/parts';

export function UpdateSettings() {
  const status = useUpdateStatus();
  const check = useCheckUpdates();
  const download = useDownloadUpdate();
  const update = status.data;
  const text =
    check.isPending || status.isPending
      ? 'Checking for updates…'
      : update?.state === 'available'
        ? `Daybreak ${update.release.version} is available.`
        : update?.state === 'current'
          ? 'You’re using the latest version.'
          : update?.state === 'error' || update?.state === 'unsupported'
            ? update.message
            : 'Couldn’t check for updates.';
  return (
    <Row label="Updates" description={text}>
      {update?.state === 'available' && (
        <Button
          size="sm"
          variant="secondary"
          loading={download.isPending}
          onClick={() => download.mutate()}
        >
          Download update
        </Button>
      )}
      <Button
        size="sm"
        variant="secondary"
        loading={check.isPending || status.isFetching}
        tooltip="Check for a newer Daybreak release"
        onClick={() => check.mutate()}
      >
        Check for updates
      </Button>
      {(check.isError || download.isError) && (
        <p role="alert" className="text-xs text-danger">
          Couldn’t complete the update check or download. Try again.
        </p>
      )}
    </Row>
  );
}
