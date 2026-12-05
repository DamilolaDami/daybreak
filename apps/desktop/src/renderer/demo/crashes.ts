// Mock mode: Sentry crash issues across the demo apps.
import type { Output } from '@daybreak/contracts';
import { FERNLY, KILN, PACE, TIDEPOOL } from './apps';
import { DAY, ago, uid, wobble } from './time';

const crash = (
  n: number,
  appId: string,
  title: string,
  culprit: string,
  events24h: number,
  median7d: number,
  users: number,
  signal: 'spike' | 'new' | 'regressed' | 'steady',
  release: string,
  firstDays: number,
) => ({
  id: uid(4, n),
  appId,
  source: 'sentry' as const,
  externalId: String(4_800_000 + n),
  shortId: `${appId === PACE ? 'PACE' : appId === TIDEPOOL ? 'TIDE' : 'FERN'}-${120 + n}`,
  title,
  culprit,
  level: 'fatal',
  permalink: null,
  firstSeen: ago(firstDays * DAY),
  lastSeen: ago(n * 7 * 60_000),
  events24h,
  median7d,
  daily: Array.from({ length: 14 }, (_, i) =>
    signal === 'spike' && i >= 12
      ? events24h * (i === 13 ? 1 : 0.4)
      : Math.max(0, Math.round(median7d * (1 + 0.4 * wobble(n, i)))),
  ).map(Math.round),
  users,
  release,
  status: 'unresolved' as const,
  signal,
  syncedAt: ago(20 * 60_000),
});

export const crashOverview: Output<'crashes.all'> = {
  setup: 'ready',
  linked: [
    {
      appId: PACE,
      project: { org: 'northlight', id: '11', slug: 'pace-notes', name: 'pace-notes' },
    },
    {
      appId: TIDEPOOL,
      project: { org: 'northlight', id: '12', slug: 'tidepool', name: 'tidepool' },
    },
    { appId: FERNLY, project: { org: 'northlight', id: '13', slug: 'fernly', name: 'fernly' } },
  ],
  unlinked: [KILN],
  issues: [
    crash(
      1,
      PACE,
      'EXC_BAD_ACCESS in HKSampleQuery',
      'HealthSync.fetchWorkouts()',
      214,
      9,
      163,
      'spike',
      '1.6.0',
      2,
    ),
    crash(
      2,
      TIDEPOOL,
      'NSInternalInconsistencyException: CKRecord zone not found',
      'CloudStore.merge(_:)',
      48,
      0,
      41,
      'new',
      '4.2.0',
      1,
    ),
    crash(
      3,
      FERNLY,
      'Fatal error: Index out of range',
      'LightMeterView.body.getter',
      6,
      4,
      6,
      'steady',
      '2.8.0',
      19,
    ),
    crash(
      4,
      TIDEPOOL,
      'SIGABRT in WidgetTimelineProvider',
      'MoodWidget.getTimeline',
      12,
      3,
      10,
      'regressed',
      '4.2.0',
      40,
    ),
  ],
  lastSyncedAt: ago(20 * 60_000),
  lastError: null,
};

export const crashList = (appId: string): Output<'crashes.list'> => {
  const link = crashOverview.linked.find((l) => l.appId === appId);
  return {
    setup: link ? 'ready' : 'not_linked',
    project: link?.project ?? null,
    issues: crashOverview.issues.filter((i) => i.appId === appId),
    lastSyncedAt: crashOverview.lastSyncedAt,
    lastError: null,
  };
};
