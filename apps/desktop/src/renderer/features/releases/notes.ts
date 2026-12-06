import { ReleaseNotesSchema } from '@daybreak/contracts';
import notes from './notes.json';

/** Bundle the notes with the app so updates never depend on a network request. */
// The JSON is shared with the website's /releases page (scripts/site-releases.mjs).
export const RELEASES = ReleaseNotesSchema.parse(notes);

/** Exact matching never advertises notes from a newer, uninstalled version. */
export const releaseForVersion = (version: string | undefined) =>
  RELEASES.find((release) => release.version === version) ?? null;
export function installedReleases(version: string | undefined) {
  const current = releaseForVersion(version);
  return current
    ? RELEASES.filter(
        (release) =>
          release.publishedAt <= current.publishedAt &&
          (release.version === current.version ||
            RELEASES.indexOf(release) > RELEASES.indexOf(current)),
      )
    : [];
}
