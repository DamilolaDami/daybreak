import { Button, IconButton } from '@daybreak/ui';
import { ChevronIcon, CloseIcon } from '../../icons';
import artwork from '../../assets/releases/whats-new.png';
import { useAppInfo, usePlans } from '../../lib/ipc';
import { isWaiting } from '../plans/open-waiting';
import { releaseForVersion } from './notes';
import { useReleases } from './release-store';

/**
 * "What's new", once per version. It steps aside while plans need you, so
 * the sidebar footer asks for one thing at a time, and it can be dismissed
 * without reading.
 */
export function ReleaseCard() {
  const info = useAppInfo();
  const plans = usePlans().data ?? [];
  const { readVersions, show, markRead } = useReleases();
  const release = releaseForVersion(info.data?.version);
  if (!release || readVersions.includes(release.version) || plans.some(isWaiting)) return null;
  return (
    <div className="relative">
      <Button
        variant="ghost"
        className="release-sidebar-card"
        tooltip="Read what changed in this version of Daybreak"
        onClick={() => show(release.version)}
      >
        <span className="release-card-body">
          <img src={artwork} alt="" className="release-card-artwork" />
          <span className="release-card-copy">
            <span className="release-card-title">What’s new in Daybreak</span>
            <span className="release-card-subtitle">Version {release.version}</span>
          </span>
          <span aria-hidden="true" className="release-card-arrow">
            <ChevronIcon />
          </span>
        </span>
      </Button>
      <IconButton
        size="sm"
        label="Dismiss what’s new"
        tipAlign="end"
        className="absolute top-1 right-1 size-6 text-fg-muted"
        onClick={() => markRead(release.version)}
      >
        <CloseIcon />
      </IconButton>
    </div>
  );
}
