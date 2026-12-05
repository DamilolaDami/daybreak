import { ReleaseNotesSchema } from '@daybreak/contracts';

/** Bundle the notes with the app so updates never depend on a network request. */
export const RELEASES = ReleaseNotesSchema.parse([
  {
    version: '0.5.0',
    publishedAt: Date.UTC(2026, 11, 5),
    title: 'Your agent can steer a release',
    summary:
      'Stop a bad rollout, get a tested fix branch, set up subscriptions in both stores and change prices for new subscribers, all as plans you approve. The agent also remembers what you tell it.',
    highlights: [
      {
        title: 'Catch a bad release and stop it',
        description:
          'The agent compares crash and ANR rates by version, shows what changed between releases, and can pause an App Store phased release or halt a Google Play rollout. Widening a rollout always asks you twice.',
        icon: 'sunrise',
      },
      {
        title: 'Fix branches that run your tests',
        description:
          'Ask for a crash fix and get a new branch in its own folder, with a regression test if your project has tests. Set a test command in Settings → Apps and the plan runs it before committing. Nothing is ever pushed.',
        icon: 'agent',
      },
      {
        title: 'Both stores, one plan',
        description:
          'Set up subscriptions on Google Play as well as the App Store, edit your Play listing, and change prices for new subscribers only. People already subscribed keep what they pay.',
        icon: 'apps',
      },
      {
        title: 'An agent that remembers',
        description:
          'Tell the agent a lasting preference and save it as a note. It reads your notes in every new chat, along with RevenueCat trends and TestFlight feedback when you ask.',
        icon: 'search',
      },
    ],
    fixes: [
      'Pages keep their layout with the agent panel open, and in narrow windows the sidebar steps aside for the agent.',
      'Long tooltips wrap instead of running past their edge.',
      'An early Windows preview is available from the website.',
    ],
  },
  {
    version: '0.4.0',
    publishedAt: Date.UTC(2026, 10, 30),
    title: 'Know when something needs you',
    summary:
      'Sync status in the sidebar shows what’s broken and how to fix it, and new settings let Daybreak start at login, stay quiet at night and sync on your schedule.',
    highlights: [
      {
        title: 'Sync status, right in the sidebar',
        description:
          'The status at the bottom of the sidebar turns red when a connection needs you. Open it to see each problem with the one action that fixes it, what’s syncing now, and how fresh each app is. Problems also show on the pages they affect.',
        icon: 'sunrise',
      },
      {
        title: 'Daybreak on your terms',
        description:
          'Start Daybreak when you log in, choose what closing the window does, set how often each source syncs, and pick quiet hours for notifications.',
        icon: 'apps',
      },
      {
        title: 'Your agent, ready to go',
        description: 'Choose the agent and model every new chat starts with.',
        icon: 'agent',
      },
    ],
    fixes: [
      'The installer has a sunrise background and a clearer drag-to-Applications layout.',
      'Background tasks keeps every sync’s history for a closer look.',
    ],
  },
  {
    version: '0.3.0',
    publishedAt: Date.UTC(2026, 10, 30),
    title: 'App Store pages, ready to ship',
    summary:
      'Set categories and your age rating step by step, let the agent add screenshots from your project, and read every review as a card with where it came from.',
    highlights: [
      {
        title: 'Categories and age rating, step by step',
        description:
          'Choose your App Store categories and answer the age-rating questions one section at a time, with plain-language hints and progress. Anything you skip stays unanswered, and nothing changes until you approve the plan.',
        icon: 'apps',
      },
      {
        title: 'Screenshots from your project',
        description:
          'Ask the agent to update your screenshots. It finds images in your app’s linked folder, picks the ones that fit each device size, and checks every file before preparing a plan for you to approve.',
        icon: 'agent',
      },
      {
        title: 'Reviews you can scan',
        description:
          'Each review is now a card with its app, rating, status and the country it came from, so you can see what needs a reply at a glance.',
        icon: 'search',
      },
      {
        title: 'A brighter morning',
        description:
          'A new sunrise on your morning brief, a clearer What’s new, and update notices that sit neatly in the sidebar.',
        icon: 'sunrise',
        action: { label: 'Make it yours', destination: 'appearance' },
      },
    ],
    fixes: [
      'Plans waiting for your approval stand out in the sidebar.',
      'Review filters leave room for their arrows.',
      'Cards no longer have a muddy glow in the corner.',
    ],
  },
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
