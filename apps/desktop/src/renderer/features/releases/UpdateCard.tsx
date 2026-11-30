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
      <div className="release-card-body">
        <img src={artwork} alt="" className="release-card-artwork" />
        <div className="release-card-copy">
          <p className="release-card-title">
            {status.state === 'ready' ? 'Your update is ready' : 'New version available'}
          </p>
          <p className="release-card-subtitle" role="status">
            {status.state === 'downloading'
              ? `Downloading Daybreak ${status.release.version} · ${Math.floor(status.percent)}%`
              : `Daybreak ${status.release.version} is ready.`}
          </p>
        </div>
      </div>
      {status.state === 'downloading' && (
        <span aria-hidden="true" className="update-card-progress">
          <i style={{ width: `${Math.floor(status.percent)}%` }} />
        </span>
      )}
      <UpdateAction status={status} />
    </section>
  );
}
