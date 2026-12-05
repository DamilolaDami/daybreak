import { useId } from 'react';
import { Button, Dialog, IconButton } from '@daybreak/ui';
import type { ReleaseNote } from '@daybreak/contracts';
import {
  CheckIcon,
  ChevronIcon,
  CloseIcon,
  SearchIcon,
  StoreIcon,
  SparkIcon,
  SunriseIcon,
} from '../../icons';
import { useAppInfo } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import artwork from '../../assets/releases/whats-new.png';
import { installedReleases, releaseForVersion } from './notes';
import { useReleases } from './release-store';

const ICONS = { search: SearchIcon, apps: StoreIcon, agent: SparkIcon, sunrise: SunriseIcon };
export function ReleaseSheet() {
  const title = useId();
  const { open, selectedVersion, show, close, markRead } = useReleases();
  const info = useAppInfo();
  const installed = info.data?.version;
  const available = installedReleases(installed);
  const release =
    available.find((note) => note.version === selectedVersion) ?? releaseForVersion(installed);
  const finish = () => {
    if (release) markRead(release.version);
    close();
  };
  const navigate = (
    destination: NonNullable<ReleaseNote['highlights'][number]['action']>['destination'],
  ) => {
    finish();
    if (destination === 'aso') useUi.getState().go('aso');
    else useUi.getState().openSettings(destination);
  };
  return (
    <Dialog open={open} onClose={close} labelledBy={title} className="release-sheet">
      <div className="release-sheet-content">
        <div className="release-sheet-close">
          <IconButton label="Close release notes" tipAlign="end" onClick={close}>
            <CloseIcon />
          </IconButton>
        </div>
        <div data-autofocus className="release-sheet-scroll">
          {info.isPending ? (
            <>
              <ReleaseHeading id={title} />
              <p role="status" className="release-empty">
                Loading release notes…
              </p>
            </>
          ) : info.isError ? (
            <>
              <ReleaseHeading id={title} />
              <div className="release-empty">
                <p role="alert">Couldn’t read the installed version.</p>
                <Button variant="secondary" onClick={() => void info.refetch()}>
                  Try again
                </Button>
              </div>
            </>
          ) : release ? (
            <>
              <section className="release-hero" aria-label={`Daybreak ${release.version}`}>
                <span aria-hidden="true" className="release-hero-sun" />
                <div className="release-hero-copy">
                  <h2 id={title} className="release-kicker">
                    What’s new
                  </h2>
                  <p className="release-meta">
                    Version {release.version} ·{' '}
                    {new Date(release.publishedAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      timeZone: 'UTC',
                    })}
                  </p>
                  <h3>{release.title}</h3>
                  <p className="release-summary">{release.summary}</p>
                </div>
                <img src={artwork} alt="" className="release-hero-artwork" />
              </section>
              <div className="release-highlights">
                {release.highlights.map((highlight) => {
                  const Icon = ICONS[highlight.icon];
                  return (
                    <section key={highlight.title} className="release-highlight">
                      <span aria-hidden="true" className="release-highlight-icon">
                        <Icon />
                      </span>
                      <h4>{highlight.title}</h4>
                      <p>{highlight.description}</p>
                      {highlight.action && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="release-highlight-action"
                          onClick={() => {
                            if (highlight.action) navigate(highlight.action.destination);
                          }}
                        >
                          {highlight.action.label}
                          <span aria-hidden="true" className="release-action-arrow">
                            <ChevronIcon />
                          </span>
                        </Button>
                      )}
                    </section>
                  );
                })}
              </div>
              {release.fixes.length > 0 && (
                <section className="release-fixes">
                  <h4>Smaller things, made better</h4>
                  <ul>
                    {release.fixes.map((fix) => (
                      <li key={fix}>
                        <span aria-hidden="true">
                          <CheckIcon />
                        </span>
                        {fix}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {available.length > 1 && (
                <details className="release-history">
                  <summary>Previous releases</summary>
                  <ol>
                    {available
                      .filter((note) => note.version !== release.version)
                      .map((note) => (
                        <li key={note.version}>
                          <Button variant="ghost" onClick={() => show(note.version)}>
                            Version {note.version}
                            <span className="release-history-title">{note.title}</span>
                          </Button>
                        </li>
                      ))}
                  </ol>
                </details>
              )}
            </>
          ) : (
            <>
              <ReleaseHeading id={title} />
              <p className="release-empty">
                You’re running Daybreak {installed}. Release notes for this build haven’t been added
                yet.
              </p>
            </>
          )}
        </div>
        <footer data-autofocus className="release-sheet-footer">
          <p>Built for the way you look after your apps.</p>
          <Button variant="primary" onClick={finish}>
            Got it
          </Button>
        </footer>
      </div>
    </Dialog>
  );
}

/** The dialog's name when there are no notes to show in the hero. */
function ReleaseHeading({ id }: { id: string }) {
  return (
    <h2 id={id} className="release-plain-heading">
      What’s new
    </h2>
  );
}
