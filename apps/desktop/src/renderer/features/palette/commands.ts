import { useRepoLink } from '../apps/repo-link-store';
import { useAppStoreSettingsDialog } from '../app/app-store-settings-state';
import { useCommandsDialog } from '../settings/commands-dialog-state';
import { useReleases } from '../releases/release-store';
import { useAppRemoval } from '../apps/remove-app-store';
import type { App, PlanSummary, Background } from '@daybreak/contracts';
import type { AppTab, SettingsSection, Theme } from '../../lib/ui-store';

export interface Command {
  id: string;
  group: 'Plans' | 'Agent' | 'Go to' | 'Apps' | 'Reviews' | 'Actions' | 'Settings';
  label: string;
  /** Quieter text after the label, e.g. the app it belongs to. */
  hint?: string;
  shortcut?: string;
  /** Extra words that should match, never shown. */
  keywords?: string;
  run: () => void;
}

export interface CommandDeps {
  apps: App[];
  checkUpdates?(): void;
  downloadUpdate?(): void;
  installUpdate?(): void;
  updateReady?: boolean;
  updateVersion?: string | null;
  plans: PlanSummary[];
  chatActions?: { id: string; label: string; hint: string; run(): void }[];
  go(view: 'brief' | 'reviews' | 'crashes' | 'aso' | 'activity'): void;
  openApp(id: string, tab?: AppTab): void;
  openPlan(id: string): void;
  openPlans(): void;
  openRecap(): void;
  openSettings(s?: SettingsSection): void;
  openAddApp(): void;
  openOnboarding(): void;
  syncReviews(): void;
  syncSales(): void;
  toggleAgent(): void;
  newChat(): void;
  toggleSidebar(): void;
  setTheme(t: Theme): void;
  setBackground(background: Background): void;
  resetAppearance(): void;
  setAgentBackground(background: 'glass' | 'plain'): void;
  ask(text: string): void;
  /** Questions the agent is waiting on. */
  questions: { id: string; label: string }[];
  answerQuestion(id: string): void;
  agentBusy: boolean;
  stopAgent(): void;
  /** Recent reviews in the current scope (one app, or all). */
  reviews: { id: string; label: string }[];
  openReview(id: string): void;
  openReviewPreferences(): void;
  analyzeReviews(): void;
}

const TABS: { tab: AppTab; label: string; keywords: string }[] = [
  { tab: 'overview', label: 'App Store page', keywords: 'listing description keywords subtitle' },
  { tab: 'builds', label: 'Builds & TestFlight', keywords: 'testflight build beta release' },
  { tab: 'sales', label: 'Sales', keywords: 'downloads proceeds revenue metrics' },
  {
    tab: 'aso',
    label: 'Search & ASO',
    keywords: 'aso keywords rank impressions page views conversion funnel competitors search',
  },
  {
    tab: 'impact',
    label: 'Release impact',
    keywords: 'release before after analysis downloads decline revenue effect',
  },
  { tab: 'reviews', label: 'Reviews', keywords: 'ratings reply' },
  { tab: 'subscriptions', label: 'Subscriptions', keywords: 'prices trial paywall iap' },
];

/** Every action in the app, as data. The palette only searches and runs them. */
export function buildCommands(d: CommandDeps): Command[] {
  const waiting = d.plans.filter((p) => ['draft', 'partial', 'failed'].includes(p.status));
  const appName = (id: string) => d.apps.find((a) => a.id === id)?.name;
  return [
    {
      id: 'updates:check',
      group: 'Actions',
      label: 'Check for Daybreak updates',
      keywords: 'version new release download',
      run: () => {
        d.openSettings('about');
        d.checkUpdates?.();
      },
    },
    ...(d.updateVersion
      ? [
          {
            id: 'updates:download',
            group: 'Actions' as const,
            label: d.updateReady
              ? `Restart to update Daybreak ${d.updateVersion}`
              : `Download Daybreak ${d.updateVersion}`,
            keywords: 'new version update installer',
            run: () => {
              d.openSettings('about');
              if (d.updateReady) d.installUpdate?.();
              else d.downloadUpdate?.();
            },
          },
        ]
      : []),
    {
      id: 'releases:open',
      group: 'Go to',
      label: 'What’s new in Daybreak',
      keywords: 'releases release notes changelog updates version',
      run: () => useReleases.getState().show(),
    },
    {
      id: 'go:activity',
      group: 'Go to',
      label: 'Background tasks and connection health',
      keywords: 'jobs failures retry sync credentials',
      shortcut: '⌘5',
      run: () => d.go('activity'),
    },
    ...d.apps
      .filter((app) => app.ascAppId && app.ascCredentialId)
      .flatMap((app) => [
        {
          id: `categories:${app.id}`,
          group: 'Apps' as const,
          label: `Edit ${app.name} App Store categories`,
          keywords: 'primary secondary category',
          run: () => useAppStoreSettingsDialog.getState().open(app.id, 'categories'),
        },
        {
          id: `age-rating:${app.id}`,
          group: 'Apps' as const,
          label: `${app.name} age-rating questionnaire`,
          keywords: 'content rating questions age',
          run: () => useAppStoreSettingsDialog.getState().open(app.id, 'ageRating'),
        },
      ]),
    ...d.apps
      .filter((app) => app.repoPath)
      .map<Command>((app) => ({
        id: `commands:${app.id}`,
        group: 'Apps',
        label: `Commands the agent can run for ${app.name}`,
        keywords: 'shell terminal cli run allow lint test analyze build fastlane',
        run: () => useCommandsDialog.getState().open(app),
      })),
    ...d.apps.map<Command>((app) => ({
      id: `repo:${app.id}`,
      group: 'Apps',
      label: app.repoPath ? `Change ${app.name} code folder` : `Link ${app.name} code folder`,
      keywords: 'repository repo git project source code link folder',
      run: () => useRepoLink.getState().open(app.id),
    })),
    ...d.apps.map<Command>((app) => ({
      id: `remove-app:${app.id}`,
      group: 'Apps',
      label: `Remove ${app.name} from Daybreak`,
      keywords: 'delete disconnect app local data',
      run: () => useAppRemoval.getState().request(app),
    })),
    ...(d.chatActions ?? []).map<Command>((action) => ({
      ...action,
      group: 'Agent',
      keywords: 'chat card action',
    })),
    ...waiting.map<Command>((p) => ({
      id: `plan:${p.id}`,
      group: 'Plans',
      label: `Review: ${p.title}`,
      ...(appName(p.appId) ? { hint: appName(p.appId) } : {}),
      keywords: 'plan approve apply',
      run: () => d.openPlan(p.id),
    })),
    {
      id: 'go:brief',
      group: 'Go to',
      label: 'Today',
      shortcut: '⌘1',
      keywords: 'brief home',
      run: () => d.go('brief'),
    },
    {
      id: 'go:reviews',
      group: 'Go to',
      label: 'Reviews',
      shortcut: '⌘2',
      keywords: 'inbox',
      run: () => d.go('reviews'),
    },
    {
      id: 'go:crashes',
      group: 'Go to',
      label: 'Crashes',
      shortcut: '⌘3',
      keywords: 'sentry errors spikes bugs',
      run: () => d.go('crashes'),
    },
    {
      id: 'go:aso',
      group: 'Go to',
      label: 'Search & ASO',
      shortcut: '⌘4',
      keywords: 'aso keywords ranks impressions conversion funnel competitors search all apps',
      run: () => d.go('aso'),
    },
    {
      id: 'go:plans',
      group: 'Go to',
      label: 'All plans',
      keywords: 'approve history',
      run: d.openPlans,
    },
    {
      id: 'go:recap',
      group: 'Go to',
      label: 'Weekly recap',
      keywords: 'week friday summary review downloads shipped',
      run: d.openRecap,
    },
    ...d.apps.flatMap<Command>((a) =>
      TABS.map((t) => ({
        id: `app:${a.id}:${t.tab}`,
        group: 'Apps',
        label: t.tab === 'overview' ? a.name : `${a.name}: ${t.label}`,
        ...(t.tab === 'overview' ? { hint: 'App Store page' } : {}),
        keywords: `${t.keywords} ${a.bundleId ?? ''} ${a.packageName ?? ''}`,
        run: () => d.openApp(a.id, t.tab),
      })),
    ),
    {
      id: 'act:add',
      group: 'Actions',
      label: 'Add an app',
      shortcut: '⌘N',
      keywords: 'connect key new',
      run: d.openAddApp,
    },
    {
      id: 'act:welcome',
      group: 'Actions',
      label: 'Show the welcome setup again',
      keywords: 'onboarding tour first run getting started',
      run: d.openOnboarding,
    },
    {
      id: 'act:sync',
      group: 'Actions',
      label: 'Fetch new reviews',
      shortcut: '⌘R',
      keywords: 'sync refresh',
      run: d.syncReviews,
    },
    {
      id: 'act:sales',
      group: 'Actions',
      label: 'Fetch sales reports',
      keywords: 'sync downloads proceeds',
      run: d.syncSales,
    },
    {
      id: 'act:agent',
      group: 'Actions',
      label: 'Show or hide the agent',
      shortcut: '⌘J',
      keywords: 'chat panel',
      run: d.toggleAgent,
    },
    {
      id: 'act:chat',
      group: 'Actions',
      label: 'New agent chat',
      keywords: 'conversation reset',
      run: d.newChat,
    },
    {
      id: 'act:sidebar',
      group: 'Actions',
      label: 'Show or hide the sidebar',
      shortcut: '⌘\\',
      run: d.toggleSidebar,
    },
    ...(['system', 'light', 'dark'] as const).map<Command>((t) => ({
      id: `theme:${t}`,
      group: 'Actions',
      label: `Theme: ${t === 'system' ? 'match system' : t}`,
      keywords: 'appearance mode',
      run: () => d.setTheme(t),
    })),
    ...(
      [
        ['first-light', 'First light'],
        ['blue-hour', 'Blue hour'],
        ['mist-coast', 'Mist coast'],
        ['lunar-dunes', 'Lunar dunes'],
        ['glass', 'Glass'],
        ['plain', 'Plain'],
      ] as const
    ).map<Command>(([id, label]) => ({
      id: `background:${id}`,
      group: 'Actions',
      label: `Background: ${label}`,
      keywords: 'appearance wallpaper artwork',
      run: () => d.setBackground(id),
    })),
    ...(['glass', 'plain'] as const).map<Command>((background) => ({
      id: `agent-background:${background}`,
      group: 'Actions',
      label: `Agent sidebar: ${background}`,
      keywords: 'appearance solid transparent background',
      run: () => d.setAgentBackground(background),
    })),
    {
      id: 'appearance:reset',
      group: 'Actions',
      label: 'Reset appearance',
      keywords: 'theme background glass accent defaults',
      run: d.resetAppearance,
    },
    {
      id: 'appearance:customize',
      group: 'Settings',
      label: 'Customize glass and accent color',
      keywords: 'appearance blur opacity intensity background',
      run: () => d.openSettings('appearance'),
    },
    ...(
      [
        [
          'general',
          'General',
          'notifications shortcuts sound audio volume questions completion quiet hours startup login background minimize close sync frequency scheduling',
        ],
        [
          'appearance',
          'Appearance',
          'theme background wallpaper glass blur opacity intensity accent color',
        ],
        [
          'agents',
          'Agents',
          'claude codex model default agent scheduled prompts schedule recurring every monday',
        ],
        ['keys', 'Store keys', 'vendor number credentials api'],
        ['apps', 'Apps', 'connected'],
        ['budget', 'Budget', 'spend cap cost'],
        ['about', 'About', 'version database'],
      ] as const
    ).map<Command>(([s, label, keywords]) => ({
      id: `settings:${s}`,
      group: 'Settings',
      label: `Settings: ${label}`,
      keywords,
      ...(s === 'general' ? { shortcut: '⌘,' } : {}),
      run: () => d.openSettings(s),
    })),
  ];
}

/**
 * Every word of the query must appear in the label, hint or keywords.
 * Label prefix matches rank first, then label matches, then the rest.
 */
export function search(commands: Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return commands;
  const scored = commands.flatMap((c) => {
    const label = c.label.toLowerCase();
    const hay = `${label} ${c.hint ?? ''} ${c.keywords ?? ''}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return [];
    const first = words[0] ?? '';
    const score =
      (label.startsWith(first) || label.includes(` ${first}`) ? 0 : 2) +
      (words.every((w) => label.includes(w)) ? 0 : 1);
    return [{ c, score }];
  });
  return scored.sort((a, b) => a.score - b.score).map((x) => x.c);
}
