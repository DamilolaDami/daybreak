import { RefreshIcon } from '../../icons';
import { useUpdateStatus } from '../../lib/ipc';
import { UpdateAction } from './UpdateAction';
import artwork from '../../assets/releases/update-available.png';

export function UpdateCard() {
  const status = useUpdateStatus().data;
  if (
    !status ||
    (status.state !== 'available' && status.state !== 'downloading' && status.state !== 'ready')
  )
    return null;
  return (
    <section aria-label="Daybreak update" className="update-sidebar-card">
      <img src={artwork} alt="" className="release-card-artwork" />
      <div className="update-card-heading">
        <span aria-hidden="true">
          <RefreshIcon />
        </span>
        <p>{status.state === 'ready' ? 'Your update is ready' : 'New version available'}</p>
      </div>
      <p className="update-card-description" role="status">
        {status.state === 'downloading'
          ? `Downloading Daybreak ${status.release.version} · ${Math.floor(status.percent)}%`
          : `Daybreak ${status.release.version} is ready.`}
      </p>
      <UpdateAction status={status} />
    </section>
  );
}
