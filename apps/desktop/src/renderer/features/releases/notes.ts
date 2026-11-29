import { ReleaseNotesSchema } from '@daybreak/contracts';

/** Bundle the notes with the app so updates never depend on a network request. */
export const RELEASES = ReleaseNotesSchema.parse([
  {
    version: '0.2.0',
    publishedAt: Date.UTC(2026, 10, 29),
    title: 'A clearer view of your apps',
    summary:
      'Understand how people find your apps, tidy your workspace, and see what changed in Daybreak.',
    highlights: [
      {
        title: 'Search & ASO, across your apps',
        description:
          'Follow your App Store funnel, keyword ranks and competitors. Check your listing and prepare improvements for review, all in one place.',
        icon: 'search',
        action: { label: 'Explore Search & ASO', destination: 'aso' },
      },
      {
        title: 'Keep the apps you want to watch',
        description:
          'Remove an app and its local data from Settings. Your published app and saved store keys stay intact, and every removal asks for confirmation.',
        icon: 'apps',
        action: { label: 'Manage connected apps', destination: 'apps' },
      },
      {
        title: 'A little more room for your morning',
        description:
          'Choose Mist coast or Lunar dunes, two original backgrounds made to soften through your workspace’s glass.',
        icon: 'sunrise',
        action: { label: 'Make it yours', destination: 'appearance' },
      },
      {
        title: 'Know when there’s a new Daybreak',
        description:
          'Daybreak checks the public release feed and offers a signed installer in the sidebar when a newer compatible version is available.',
        icon: 'apps',
      },
    ],
    fixes: [
      'Dropdown arrows sit comfortably inside their controls.',
      'Screenshot reorder arrows stay visible.',
      'Analytics setup no longer creates a redundant plan when reporting is already enabled.',
    ],
  },
  {
    version: '0.1.0',
    publishedAt: Date.UTC(2026, 10, 29),
    title: 'Meet Daybreak',
    summary:
      'A calmer home for your apps, with a morning brief and an agent that prepares changes for your approval.',
    highlights: [
      {
        title: 'Start with what needs you',
        description:
          'Bring together reviews, crashes, downloads and store status in a daily brief.',
        icon: 'sunrise',
      },
      {
        title: 'An agent beside your work',
        description:
          'Investigate your apps with your own agent sign-in, inline charts, evidence cards and questions. Review plans before any store or repository change.',
        icon: 'agent',
      },
    ],
    fixes: [],
  },
]);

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
