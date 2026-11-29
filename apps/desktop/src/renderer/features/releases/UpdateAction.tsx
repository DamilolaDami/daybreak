import { Button } from '@daybreak/ui';
import type { UpdateStatus } from '@daybreak/contracts';
import { useDownloadUpdate, useInstallUpdate } from '../../lib/ipc';

export function UpdateAction({ status }: { status: UpdateStatus }) {
  const download = useDownloadUpdate();
  const install = useInstallUpdate();
  const ready = status.state === 'ready';
  if (!['available', 'downloading', 'ready'].includes(status.state)) return null;
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        loading={download.isPending || install.isPending || status.state === 'downloading'}
        tooltip={
          ready
            ? 'Restart Daybreak and install the downloaded update'
            : 'Download and verify the signed update in the background'
        }
        onClick={() => (ready ? install.mutate() : download.mutate())}
      >
        {ready
          ? 'Restart to update'
          : status.state === 'downloading'
            ? 'Downloading update'
            : 'Download update'}
      </Button>
      {(download.isError || install.isError) && (
        <p role="alert" className="update-card-error">
          {install.isError
            ? 'Couldn’t restart. Finish any active agent turn or applied plan, then try again.'
            : 'Couldn’t download the update. Try again.'}
        </p>
      )}
    </>
  );
}
