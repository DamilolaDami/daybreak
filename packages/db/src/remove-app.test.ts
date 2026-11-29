import { afterEach, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDatabase, type OpenedDatabase } from './open';
import { createAppRepo } from './repos/apps';
import { removeAppData } from './repos/remove-app';
import { enqueueJob, claimNextJob } from './repos/jobs';
import {
  apps,
  auditLog,
  credentials,
  jobs,
  plans,
  reviews,
  reviewWork,
  salesDays,
  settings,
  keywordRanks,
} from './schema';
const opened: OpenedDatabase[] = [];
afterEach(() => opened.splice(0).forEach((db) => db.close()));
async function setup() {
  const handle = await openDatabase(':memory:');
  opened.push(handle);
  const { db } = handle;
  db.insert(credentials)
    .values({ id: 'key', kind: 'asc', label: 'Shared key', secretRef: 'ref', last4: '1234' })
    .run();
  const repo = createAppRepo(db);
  const input = {
    name: 'First',
    bundleId: null,
    packageName: null,
    ascAppId: '123',
    ascCredentialId: 'key',
    playCredentialId: null,
    repoPath: null,
  };
  const first = repo.create(input);
  const second = repo.create({ ...input, name: 'Second', ascAppId: '456' });
  db.insert(plans).values({ id: 'plan', appId: first.id, kind: 'reply', goal: 'Reply' }).run();
  db.insert(reviews)
    .values({
      id: 'review',
      appId: first.id,
      store: 'app_store',
      storeReviewId: 'external',
      rating: 1,
      body: 'Help',
      createdAt: 1,
    })
    .run();
  db.insert(reviewWork).values({ reviewId: 'review', sourceKey: 'source', planId: 'plan' }).run();
  db.insert(salesDays).values({ appId: first.id, date: '2026-11-01', status: 'available' }).run();
  db.insert(keywordRanks)
    .values({ appId: first.id, keyword: 'test', country: 'us', date: '2026-11-01', rank: 5 })
    .run();
  db.insert(settings)
    .values([
      { key: `aso.keywords:${first.id}`, valueJson: { keywords: ['test'] } },
      { key: `aso.keywords:${second.id}`, valueJson: { keywords: ['keep'] } },
      { key: 'brief.latest', valueJson: { old: true } },
    ])
    .run();
  db.insert(auditLog)
    .values({ actor: 'agent', action: 'plan.step.done', target: `${first.id}/plan/step` })
    .run();
  return { db, first, second };
}
it('removes app data atomically while keeping other apps, shared keys and audit history', async () => {
  const { db, first, second } = await setup();
  enqueueJob(db, { type: 'reviews.sync', payload: { appId: first.id } });
  enqueueJob(db, { type: 'plan.apply', payload: { planId: 'plan' } });
  const keep = enqueueJob(db, { type: 'sales.sync', payload: { credentialId: 'key' } });
  removeAppData(db, first.id);
  expect(
    db
      .select()
      .from(apps)
      .all()
      .map((a) => a.id),
  ).toEqual([second.id]);
  expect(db.select().from(credentials).all()).toHaveLength(1);
  for (const table of [reviews, reviewWork, plans, salesDays, keywordRanks])
    expect(db.select().from(table).all()).toEqual([]);
  expect(
    db
      .select()
      .from(jobs)
      .all()
      .map((j) => j.id),
  ).toEqual([keep]);
  expect(
    db
      .select()
      .from(auditLog)
      .all()
      .map((row) => row.action),
  ).toEqual(['plan.step.done', 'app.removed']);
  expect(
    db
      .select()
      .from(settings)
      .all()
      .map((row) => row.key),
  ).toEqual([`aso.keywords:${second.id}`]);
});
it.each(['approved', 'running'] as const)('blocks removal while a plan is %s', async (status) => {
  const { db, first } = await setup();
  db.update(plans).set({ status }).where(eq(plans.id, 'plan')).run();
  expect(() => removeAppData(db, first.id)).toThrow(/approved plan/);
  expect(db.select().from(apps).all()).toHaveLength(2);
  expect(db.select().from(reviews).all()).toHaveLength(1);
});
it('rolls back pending-job deletion if a shared report job is running', async () => {
  const { db, first } = await setup();
  const queued = enqueueJob(db, {
    type: 'reviews.sync',
    payload: { appId: first.id },
    priority: 100,
  });
  enqueueJob(db, { type: 'sales.sync', payload: { credentialId: 'key' }, priority: 1 });
  claimNextJob(db, 'worker');
  expect(() => removeAppData(db, first.id)).toThrow(/background job/);
  expect(db.select().from(jobs).where(eq(jobs.id, queued)).get()?.status).toBe('queued');
  expect(db.select().from(apps).all()).toHaveLength(2);
});
it('reports missing apps without touching the database', async () => {
  const { db } = await setup();
  expect(() => removeAppData(db, 'absent')).toThrow(/no longer/);
  expect(db.select().from(apps).all()).toHaveLength(2);
});
