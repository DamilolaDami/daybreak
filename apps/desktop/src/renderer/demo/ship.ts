// Mock mode for getting an app ready for the App Store: a release plan the
// agent drafted for Fernly 2.9.0, its readiness checklist, ASO insights, and
// the chat that produced them.
import type { Output } from '@daybreak/contracts';
import { FERNLY, appName } from './apps';
import { HOUR, ago, uid } from './time';

type Plan = Output<'plans.get'>;
type Step = Plan['steps'][number];

export const RELEASE_PLAN = uid(3, 4);

const step = (
  n: number,
  group: string,
  title: string,
  detail: string,
  change: Step['change'],
): Step => ({
  id: uid(6, n),
  ordinal: n,
  kind: 'release',
  input: {},
  destructive: false,
  status: 'pending',
  title,
  detail,
  change,
  group,
});

export const releasePlan: Plan = {
  id: RELEASE_PLAN,
  appId: FERNLY,
  kind: 'release',
  title: 'Get Fernly 2.9.0 ready for App Review',
  goal: 'Ship repot reminders with release notes, sharper keywords and review notes, then submit',
  status: 'draft',
  steps: [
    step(
      0,
      'Version 2.9.0',
      'Create version 2.9.0',
      'New App Store version · manual release',
      'create',
    ),
    step(1, 'Version 2.9.0', 'Attach build 214', '2.9.0 (214) · processed yesterday', 'update'),
    step(2, 'Version 2.9.0', 'Answer export compliance', 'Uses no non-exempt encryption', 'update'),
    step(
      3,
      'App Store text · English (U.S.)',
      'Write What’s New',
      '“Repot reminders that follow the seasons, a sharper light meter in dim rooms, and fixes.”',
      'update',
    ),
    step(
      4,
      'App Store text · English (U.S.)',
      'Update keywords',
      'plant,care,water,houseplant → repot,watering,succulent,humidity,light meter,monstera',
      'update',
    ),
    step(
      5,
      'App Store text · English (U.S.)',
      'Update promotional text',
      '“Measure the light at any window. Now with repot reminders.”',
      'update',
    ),
    step(
      6,
      'App Review',
      'Add notes for the reviewer',
      'No sign-in needed. The light meter asks for the camera.',
      'update',
    ),
    step(7, 'App Review', 'Phased release', 'Roll out to people over 7 days', 'update'),
    step(
      8,
      'App Review',
      'Submit for review',
      'Send 2.9.0 to App Review once the steps above succeed',
      'create',
    ),
  ],
  confirmedDestructive: [],
  createdAt: ago(0.4 * HOUR),
  approvedAt: null,
};

export const fernlyReadiness: Output<'release.readiness'> = {
  version: {
    id: 'v-fernly-next',
    versionString: '2.9.0',
    state: 'PREPARE_FOR_SUBMISSION',
    editable: true,
  },
  checks: [
    { id: 'build', label: 'Build', status: 'ok', detail: '2.9.0 (214) is processed', fix: null },
    {
      id: 'whatsnew',
      label: 'What’s New',
      status: 'missing',
      detail: 'Not written yet. Daybreak can draft it from the 23 commits since 2.8.1.',
      fix: 'agent',
    },
    {
      id: 'keywords',
      label: 'Keywords',
      status: 'warning',
      detail: '“plant” and “care” repeat words already in your name and subtitle',
      fix: 'agent',
    },
    {
      id: 'shots',
      label: 'Screenshots',
      status: 'ok',
      detail: 'iPhone 6.9″ and iPad 13″ sets',
      fix: null,
    },
    { id: 'contact', label: 'App Review contact', status: 'ok', detail: 'Added', fix: null },
    {
      id: 'compliance',
      label: 'Export compliance',
      status: 'missing',
      detail: 'Build 214 hasn’t answered the encryption question',
      fix: 'agent',
    },
    {
      id: 'textLimits',
      label: 'Text length',
      status: 'missing',
      detail: 'Over Apple’s limit: de-DE subtitle 34/30.',
      fix: 'agent',
    },
    {
      id: 'languages',
      label: 'Other languages',
      status: 'ok',
      detail: '3 more filled in.',
      fix: null,
    },
    {
      id: 'subscriptions',
      label: 'Subscriptions',
      status: 'ok',
      detail: '2 ready.',
      fix: null,
    },
    {
      id: 'usageStrings',
      label: 'Permission prompts',
      status: 'missing',
      detail:
        'Empty in Info.plist: NSCameraUsageDescription. Apple rejects a permission prompt with no reason; write one for each.',
      fix: 'user',
    },
    {
      id: 'privacyManifest',
      label: 'Privacy manifest',
      status: 'ok',
      detail: 'PrivacyInfo.xcprivacy is in the project.',
      fix: null,
    },
  ],
  ready: false,
};

export const fernlyInsights: Output<'aso.insights'> = {
  audit: {
    version: 'next',
    // Matches what core's listing audit returns for Fernly's demo listing:
    // name "Fernly", subtitle "Plant care & light meter", and the keyword
    // field in demo/store.ts.
    findings: [
      {
        id: 'keywords-repeat-title',
        severity: 'fix',
        field: 'keywords',
        title: '4 keywords are already in the name or subtitle',
        detail:
          '“plant”, “care”, “light”, “meter”: search already reads these from your name or subtitle, so repeating them wastes characters.',
      },
      {
        id: 'keywords-room',
        severity: 'improve',
        field: 'keywords',
        title: '70 keyword characters free',
        detail:
          'Add more single words (not phrases): Apple combines words across the name, subtitle and keywords.',
      },
      {
        id: 'promo-missing',
        severity: 'improve',
        field: 'promotionalText',
        title: 'No promotional text',
        detail:
          'Search doesn’t read it, but it’s the first line on your page and can change any time without a review.',
      },
    ],
    usage: { name: 6, subtitle: 24, keywords: 52 },
    terms: [
      { term: 'plant', waste: 'in_name' },
      { term: 'care', waste: 'in_name' },
      { term: 'water', waste: null },
      { term: 'light', waste: 'in_name' },
      { term: 'meter', waste: 'in_name' },
      { term: 'repot', waste: null },
      { term: 'succulent', waste: null },
      { term: 'monstera', waste: null },
    ],
    cleanedKeywords: 'water,repot,succulent,monstera',
    canApply: true,
  },
  ideas: [
    {
      term: 'plant watering app',
      source: 'near_miss',
      why: 'You’re #18. A few places would put you on the first screen.',
      rank: 18,
      tracked: false,
    },
    {
      term: 'indoor plants',
      source: 'near_miss',
      why: 'You’re #24, just off the second screen.',
      rank: 24,
      tracked: false,
    },
    {
      term: 'plant care tracker',
      source: 'competitors',
      why: 'Planta and two others rank top 10 with it.',
      rank: null,
      tracked: false,
    },
    {
      term: 'garden journal',
      source: 'competitors',
      why: 'Three apps you meet often use it in their subtitle.',
      rank: null,
      tracked: false,
    },
    {
      term: 'repot',
      source: 'reviews',
      why: 'Nine reviews this month ask about repotting.',
      rank: null,
      tracked: false,
    },
    {
      term: 'humidity',
      source: 'reviews',
      why: 'People mention it alongside the light meter.',
      rank: null,
      tracked: false,
    },
  ],
  experiments: [
    {
      id: 'ppo1',
      name: 'Light meter first',
      state: 'IN_PROGRESS',
      trafficProportion: 30,
      startDate: ago(6 * 24 * HOUR),
      endDate: null,
      treatments: ['Light meter first', 'Plant list first'],
    },
  ],
  notes: [],
};

type Saved = NonNullable<Output<'chat.get'>>;

const releaseThread: Saved['thread'] = {
  id: 'demo-release',
  engine: 'claude',
  sessionId: null,
  title: 'Get Fernly 2.9 ready for the App Store',
  createdAt: ago(0.5 * HOUR),
  updatedAt: ago(0.4 * HOUR),
};

export const releaseChat: Saved = {
  thread: releaseThread,
  messages: [
    {
      id: 'r1',
      role: 'user',
      engine: 'claude',
      parts: [{ kind: 'text', text: 'Get Fernly 2.9 ready for the App Store and submit it.' }],
    },
    {
      id: 'r2',
      role: 'assistant',
      engine: 'claude',
      parts: [
        { kind: 'tool', id: 's1', name: 'get_release_readiness', status: 'done' },
        { kind: 'tool', id: 's2', name: 'get_builds', status: 'done' },
        { kind: 'tool', id: 's3', name: 'get_release_commits', status: 'done' },
        { kind: 'tool', id: 's4', name: 'audit_listing', status: 'done' },
        { kind: 'tool', id: 's5', name: 'propose_release', status: 'done' },
        {
          kind: 'text',
          text: 'Build **214** is processed, so 2.9.0 can go today. Three things were missing, and I’ve filled them in:\n\n- **What’s New**, written from the 23 commits since 2.8.1\n- **Keywords**: “plant” and “care” were already in your name, so I swapped in *repot* and *humidity*\n- **Export compliance** for build 214\n\nI also added reviewer notes and a 7-day phased release. Nothing is sent to Apple until you approve.',
        },
        {
          kind: 'plan',
          plan: {
            id: RELEASE_PLAN,
            title: releasePlan.title,
            appName: appName(FERNLY),
            summary: '9 steps · submits for review last',
          },
        },
      ],
    },
  ],
};
