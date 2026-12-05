// Mock mode: background work and connection health, with one connection
// failing so the error states show.
import type { Output } from '@daybreak/contracts';
import { FERNLY, KILN, PACE, TIDEPOOL } from './apps';
import { HOUR, NOW, ago, uid } from './time';

type Job = NonNullable<Output<'activity.snapshot'>['data']>['jobs'][number];
type Connection = NonNullable<Output<'activity.snapshot'>['data']>['connections'][number];

const job = (
  n: number,
  title: string,
  scope: string,
  status: Job['status'],
  minutes: number,
  extra: Partial<Job> = {},
): Job => ({
  id: uid(7, n),
  title,
  scope,
  status,
  createdAt: ago(minutes * 60_000 + 5_000),
  startedAt: status === 'queued' ? null : ago(minutes * 60_000),
  finishedAt: status === 'done' || status === 'dead' ? ago(minutes * 60_000 - 8_000) : null,
  runAt: status === 'queued' ? NOW + minutes * 60_000 : ago(minutes * 60_000),
  attempts: status === 'queued' ? 0 : 1,
  maxAttempts: 5,
  errorCode: null,
  hasError: false,
  canRetry: status === 'done' || status === 'dead',
  ...extra,
});

const connection = (
  source: Connection['source'],
  appId: string,
  label: string,
  detail: string,
  status: Connection['status'],
  minutes: number | null,
  extra: Partial<Connection> = {},
): Connection => ({
  id: `${source}:${appId}`,
  source,
  scopeId: appId,
  label,
  detail,
  appId,
  status,
  attemptedAt: minutes === null ? null : ago(minutes * 60_000),
  lastSuccessAt: status === 'ok' && minutes !== null ? ago(minutes * 60_000) : ago(26 * HOUR),
  errorCode: null,
  canCheck: source !== 'store',
  ...extra,
});

export const activity: Output<'activity.snapshot'> = {
  worker: 'ready',
  checkedAt: NOW,
  data: {
    at: NOW,
    counts: { queued: 2, running: 1, failed: 1 },
    jobs: [
      job(1, 'Sync reviews', 'Fernly', 'running', 0.2),
      job(2, 'Check keyword ranks', 'Tidepool', 'queued', 12),
      job(3, 'Fetch sales reports', 'All apps', 'queued', 45),
      job(4, 'Sync reviews', 'Pace Notes', 'dead', 9, {
        attempts: 5,
        hasError: true,
        errorCode: 'AUTH_EXPIRED',
      }),
      job(5, 'Sync crashes', 'Tidepool', 'done', 18),
      job(6, 'Sync reviews', 'Tidepool', 'done', 18),
      job(7, 'Fetch App Store analytics', 'Fernly', 'done', 64),
    ],
    connections: [
      connection('reviews', TIDEPOOL, 'Tidepool reviews', 'App Store and Google Play', 'ok', 18),
      connection('reviews', FERNLY, 'Fernly reviews', 'App Store', 'ok', 0.2),
      connection('reviews', PACE, 'Pace Notes reviews', 'Google Play', 'error', 9, {
        errorCode: 'AUTH_EXPIRED',
      }),
      connection(
        'sales',
        TIDEPOOL,
        'Sales reports',
        'Northlight Studio · vendor 89123456',
        'ok',
        120,
      ),
      connection('crashes', TIDEPOOL, 'Tidepool crashes', 'Sentry · tidepool', 'ok', 18),
      connection('crashes', KILN, 'Kiln crashes', 'Sentry project not linked', 'setup', null),
      connection('analytics', FERNLY, 'Fernly analytics', 'App Store analytics reports', 'ok', 64),
      connection(
        'keywords',
        TIDEPOOL,
        'Tidepool keyword ranks',
        '10 terms · United States',
        'unchecked',
        null,
      ),
    ],
  },
};
