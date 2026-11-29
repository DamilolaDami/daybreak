import { Button } from '@daybreak/ui';
import { ChevronIcon } from '../../icons';
import artwork from '../../assets/releases/whats-new.png';
import { useAppInfo } from '../../lib/ipc';
import { releaseForVersion } from './notes';
import { useReleases } from './release-store';

export function ReleaseCard() {
  const info = useAppInfo();
  const { readVersions, show } = useReleases();
  const release = releaseForVersion(info.data?.version);
  if (!release || readVersions.includes(release.version)) return null;
  return (
    <Button
      variant="ghost"
      className="release-sidebar-card"
      tooltip="Read what changed in this version of Daybreak"
      onClick={() => show(release.version)}
    >
      <img src={artwork} alt="" className="release-card-artwork" />
      <span className="release-card-body">
        <span className="release-card-copy">
          <span className="release-card-title">What’s new in Daybreak</span>
          <span className="release-card-subtitle">Version {release.version} · Take a look</span>
        </span>
        <span aria-hidden="true" className="release-card-arrow">
          <ChevronIcon />
        </span>
      </span>
    </Button>
  );
}
