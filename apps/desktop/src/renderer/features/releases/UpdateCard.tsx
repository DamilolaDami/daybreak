import { Button } from '@daybreak/ui';
import { RefreshIcon } from '../../icons';
import { useDownloadUpdate, useUpdateStatus } from '../../lib/ipc';

export function UpdateCard() {
  const status = useUpdateStatus().data;
  const download = useDownloadUpdate();
  if (status?.state !== 'available') return null;
  return (
    <section aria-label="Daybreak update" className="update-sidebar-card">
      <div className="update-card-heading">
        <span aria-hidden="true">
          <RefreshIcon />
        </span>
        <p>New version available</p>
      </div>
      <p className="update-card-description">Daybreak {status.release.version} is ready.</p>
      <Button
        size="sm"
        variant="secondary"
        loading={download.isPending}
        tooltip="Download the signed macOS installer"
        onClick={() => download.mutate()}
      >
        Download update
      </Button>
      {download.isError && (
        <p role="alert" className="update-card-error">
          Couldn’t open the download. Try again.
        </p>
      )}
    </section>
  );
}
