import { afterEach, expect, it } from 'vitest';
import {
  openDatabase,
  createActivityRepo,
  createSettingsRepo,
  enqueueJob,
  claimNextJob,
  failJob,
} from '@daybreak/db';
import { readActivity } from './activity';
import { recordSyncHealth } from './sync-health';
import { SyncHealthSchema } from '@daybreak/contracts';
const closes: (() => void)[] = [];
afterEach(() => closes.splice(0).forEach((close) => close()));
it('preserves last success after auth failure and excludes raw job data from snapshots', async () => {
  const { db, close } = await openDatabase(':memory:');
  closes.push(close);
  const settings = createSettingsRepo(db);
  recordSyncHealth(settings, 'sales', 'key', null, 100);
  recordSyncHealth(settings, 'sales', 'key', 'AUTH_EXPIRED', 200);
  expect(settings.get('health.sales:key', SyncHealthSchema)).toEqual({
    attemptedAt: 200,
    lastSuccessAt: 100,
    errorCode: 'AUTH_EXPIRED',
  });
  enqueueJob(db, {
    type: 'sales.sync',
    payload: { credentialId: 'key', token: 'SECRET_PAYLOAD' },
    dedupeKey: 'sales.sync:key',
    runAt: 0,
    maxAttempts: 1,
  });
  const job = claimNextJob(db, 'worker');
  if (!job) throw new Error('Missing job');
  failJob(db, job, 'SECRET_ERROR', Date.now(), 'AUTH_EXPIRED');
  const snapshot = readActivity({
    apps: [],
    credentials: [
      {
        id: 'key',
        kind: 'asc',
        label: 'My key',
        last4: '1234',
        detail: 'ASC',
        addedAt: 0,
        secretRef: 'secret:SECRET_REF',
        fingerprint: 'SECRET_FINGERPRINT',
        meta: {},
        vendorNumber: '123',
        reportsBucket: null,
      },
    ],
    settings,
    jobs: createActivityRepo(db),
  });
  expect(snapshot.connections[0]).toMatchObject({
    status: 'error',
    lastSuccessAt: 100,
    errorCode: 'AUTH_EXPIRED',
  });
  expect(JSON.stringify(snapshot)).not.toContain('SECRET');
  expect(snapshot.jobs[0]).toMatchObject({ title: 'Sync sales', hasError: true, canRetry: true });
});
