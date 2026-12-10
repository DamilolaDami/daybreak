import type { Output } from '@daybreak/contracts';
import { FERNLY, TIDEPOOL, appName, apps, icons } from './apps';
import { REPLY_PLAN } from './brief';
import { reviews } from './reviews';
import { DAY, HOUR, ago, uid } from './time';
import { fernlyReadiness, releasePlan } from './ship';
import { pullRequestPlan, shipPlan } from './ship-pr';

type Plan = Output<'plans.get'>;

const replyPlan: Plan = {
  id: REPLY_PLAN,
  appId: TIDEPOOL,
  kind: 'replies',
  title: 'Reply to 3 Tidepool reviews',
  goal: 'Answer the people hit by the 4.2 sync bug before 4.2.1 ships',
  status: 'draft',
  steps: reviews
    .filter((r) => r.appId === TIDEPOOL && r.status === 'drafted')
    .map((r, i) => ({
      id: uid(5, i + 1),
      ordinal: i,
      kind: 'review.reply',
      input: { reviewId: r.id },
      destructive: false,
      status: 'pending',
      title: `Reply to ${r.author ?? 'a reviewer'} (${r.rating}★)`,
      detail: r.title ?? r.body.slice(0, 60),
      change: 'create',
      group: 'App Store replies',
    })),
  confirmedDestructive: [],
  createdAt: ago(1.4 * HOUR),
  approvedAt: null,
};

const listingPlan: Plan = {
  id: uid(3, 2),
  appId: FERNLY,
  kind: 'listing',
  title: 'New Fernly subtitle and keywords',
  goal: 'Rank for “plant care” and “light meter”',
  status: 'succeeded',
  steps: [],
  confirmedDestructive: [],
  createdAt: ago(8 * DAY),
  approvedAt: ago(8 * DAY),
};

export const plans: Plan[] = [replyPlan, shipPlan, pullRequestPlan, releasePlan, listingPlan];

export const planSummaries: Output<'plans.list'> = [
  ...plans.map((p) => ({
    id: p.id,
    appId: p.appId,
    kind: p.kind,
    title: p.title,
    status: p.status,
    createdAt: p.createdAt,
    steps: p.steps.length || 2,
    done: p.status === 'succeeded' ? p.steps.length || 2 : 0,
    failed: 0,
  })),
  {
    id: uid(3, 3),
    appId: TIDEPOOL,
    kind: 'release',
    title: 'Submit Tidepool 4.2.1 for review',
    status: 'succeeded',
    createdAt: ago(20 * HOUR),
    steps: 5,
    done: 5,
    failed: 0,
  },
];

export const changes = (appId: string): Output<'changes.list'> =>
  appId === FERNLY
    ? [
        {
          planId: listingPlan.id,
          kind: 'listing',
          title: listingPlan.title,
          at: ago(8 * DAY),
          date: new Date(ago(8 * DAY)).toISOString().slice(0, 10),
          steps: 2,
          undoable: true,
          revertOf: null,
        },
      ]
    : [];

const copy: Record<string, [subtitle: string, category: string, description: string]> = {
  [TIDEPOOL]: [
    'A calm journal for your evenings',
    'Health & Fitness',
    'Two minutes a night to notice how you feel. Gentle prompts, mood trends and no streak guilt.',
  ],
  [FERNLY]: [
    'Plant care & light meter',
    'Lifestyle',
    'Know what every plant needs. Measure the light at any window, get watering reminders that follow the seasons.',
  ],
};

const keywords: Record<string, string> = {
  [TIDEPOOL]: 'journal,mood,calm,gratitude,reflect',
  [FERNLY]: 'plant,care,water,light,meter,repot,succulent,monstera',
};

export function listing(appId: string): Output<'store.listing'> {
  const name = appName(appId);
  const [subtitle, category, description] = copy[appId] ?? [
    'Made by a small studio',
    'Productivity',
    `${name} does one thing well.`,
  ];
  const version = {
    id: `v-${appId}`,
    localizationId: `l-${appId}`,
    versionString: appId === TIDEPOOL ? '4.2.0' : '2.8.1',
    state: 'READY_FOR_SALE',
    editable: false,
    locale: 'en-US',
    description,
    keywords: keywords[appId] ?? 'notes,simple,daily',
    promotionalText: null,
    whatsNew: 'Fresh evening prompts and a faster home screen.',
    supportUrl: 'https://example.com/support',
    marketingUrl: null,
  };
  return {
    name,
    subtitle,
    primaryCategory: category,
    secondaryCategory: null,
    privacyPolicyUrl: 'https://example.com/privacy',
    iconUrl: icons[appId] ?? null,
    live: version,
    next:
      appId === FERNLY
        ? {
            ...version,
            id: 'v-fernly-next',
            versionString: '2.9.0',
            state: 'PREPARE_FOR_SUBMISSION',
            editable: true,
            whatsNew: null,
          }
        : appId === TIDEPOOL
          ? {
              ...version,
              id: 'v-next',
              versionString: '4.2.1',
              state: 'WAITING_FOR_REVIEW',
              whatsNew: 'Fixes iCloud sync between iPhone and iPad, and the mood widget.',
            }
          : null,
    nextInfo:
      appId === FERNLY
        ? {
            localizationId: `info-${appId}`,
            state: 'PREPARE_FOR_SUBMISSION',
            editable: true,
            name,
            subtitle,
          }
        : null,
    screenshots: [],
    nextScreenshots: null,
  };
}

export function builds(appId: string): Output<'store.builds'> {
  return {
    builds: [
      {
        id: `b-${appId}-1`,
        buildNumber: appId === FERNLY ? '214' : '212',
        version: appId === TIDEPOOL ? '4.2.1' : '2.9.0',
        uploadedAt: ago(26 * HOUR),
        expiresAt: ago(-89 * DAY),
        expired: false,
        processingState: 'VALID',
        usesNonExemptEncryption: false,
        iconUrl: icons[appId] ?? null,
        internalState: 'IN_BETA_TESTING',
        externalState: 'BETA_APPROVED',
        betaReviewState: 'APPROVED',
        betaGroupIds: ['g1', 'g2'],
        appStoreVersionId: appId === TIDEPOOL ? 'v-next' : null,
        whatToTest: 'iCloud sync between two devices, and the mood widget after midnight.',
      },
    ],
    groups: [
      {
        id: 'g1',
        name: 'Studio',
        internal: true,
        hasAccessToAllBuilds: true,
        publicLink: null,
        testers: 3,
      },
      {
        id: 'g2',
        name: 'Early birds',
        internal: false,
        hasAccessToAllBuilds: false,
        publicLink: 'https://testflight.apple.com/join/demo',
        testers: 486,
      },
    ],
    nextVersion:
      appId === FERNLY
        ? {
            id: 'v-fernly-next',
            versionString: '2.9.0',
            state: 'PREPARE_FOR_SUBMISSION',
            editable: true,
            buildId: null,
          }
        : appId === TIDEPOOL
          ? {
              id: 'v-next',
              versionString: '4.2.1',
              state: 'WAITING_FOR_REVIEW',
              editable: false,
              buildId: `b-${appId}-1`,
            }
          : null,
  };
}

export const readiness = (appId: string): Output<'release.readiness'> =>
  appId === FERNLY ? fernlyReadiness : tidepoolReadiness;

const tidepoolReadiness: Output<'release.readiness'> = {
  version: { id: 'v-next', versionString: '4.2.1', state: 'WAITING_FOR_REVIEW', editable: false },
  checks: [
    { id: 'build', label: 'Build attached', status: 'ok', detail: 'Build 212 (4.2.1)', fix: null },
    { id: 'whatsnew', label: 'What’s New', status: 'ok', detail: 'Written', fix: null },
    { id: 'shots', label: 'Screenshots', status: 'ok', detail: '6.9″ and 13″ sets', fix: null },
  ],
  ready: true,
};

export const appIds = apps.map((a) => a.id);
