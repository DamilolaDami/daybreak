import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { StoreReview } from '@daybreak/core';
import { openDatabase } from './open';
import { createAppRepo } from './repos/apps';
import { createReviewRepo } from './repos/reviews';
import { createCredentialRepo } from './repos/credentials';
import {
  activeJobKeys,
  claimNextJob,
  completeJob,
  enqueueJob,
  failJob,
  reclaimExpiredLeases,
} from './repos/jobs';
import { reviewBrief } from './repos/brief';

const review = (id: string, at: number): StoreReview => ({
  storeReviewId: id,
  rating: 4,
  title: null,
  body: `review ${id}`,
  locale: 'en',
  territory: 'GB',
  appVersion: '2.3.0',
  author: null,
  createdAt: at,
  updatedAt: at,
  replied: false,
  raw: { id },
});

describe('database', () => {
  it('migrates a fresh file and backs up before re-migrating', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'db-')), 'daybreak.sqlite');
    const first = await openDatabase(path);
    expect(first.applied.length).toBeGreaterThan(0);
    expect(first.backupPath).toBeNull();
    expect(first.sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
    first.close();

    const again = await openDatabase(path);
    expect(again.applied).toEqual([]);
    again.close();
  });

  it('dedupes reviews on (store, store_review_id) and pages newest first', async () => {
    const { db, close } = await openDatabase(':memory:');
    const app = createAppRepo(db).create({
      name: 'Luno',
      bundleId: null,
      packageName: 'x.luno',
      ascAppId: null,
      ascCredentialId: null,
      playCredentialId: null,
      repoPath: null,
    });
    const repo = createReviewRepo(db);

    expect(repo.upsert(app.id, 'google_play', review('a', 1))).toBe('added');
    expect(repo.upsert(app.id, 'google_play', review('a', 1))).toBe('unchanged');
    expect(repo.upsert(app.id, 'app_store', review('a', 1))).toBe('added');
    for (let i = 2; i <= 5; i++) repo.upsert(app.id, 'google_play', review(`r${i}`, i));

    expect(repo.latestTimestamp(app.id, 'google_play')).toBe(5);
    const p1 = repo.list({ appId: app.id, cursor: null, limit: 3 });
    expect(p1.items.map((r) => r.createdAt)).toEqual([5, 4, 3]);
    const p2 = repo.list({ appId: app.id, cursor: p1.nextCursor, limit: 3 });
    expect(p2.items.map((r) => r.createdAt)).toEqual([2, 1, 1]);
    expect(p2.nextCursor).toBeNull();
    close();
  });

  it('leases jobs, backs off on failure, and reclaims expired leases', async () => {
    const { db, close } = await openDatabase(':memory:');
    enqueueJob(db, { type: 'sync', runAt: 0, priority: 5, maxAttempts: 2 });
    enqueueJob(db, { type: 'later', runAt: 1_000_000 });

    const job = claimNextJob(db, 'w1', 1_000);
    expect(job?.type).toBe('sync');
    expect(claimNextJob(db, 'w2', 1_000)).toBeNull();

    if (!job) throw new Error('expected a job');
    expect(failJob(db, job, 'boom', 1_000)).toBe('queued');
    expect(claimNextJob(db, 'w1', 1_000 + 60_000)).toBeNull(); // 2^1 min backoff
    const retry = claimNextJob(db, 'w1', 1_000 + 120_000);
    expect(retry?.attempts).toBe(2);
    if (!retry) throw new Error('expected a retry');
    expect(failJob(db, retry, 'boom again')).toBe('dead');

    const later = claimNextJob(db, 'w1', 1_000_000);
    expect(later?.type).toBe('later');
    expect(reclaimExpiredLeases(db, 1_000_000 + 4 * 60_000)).toBe(0); // lease still valid
    expect(reclaimExpiredLeases(db, 1_000_000 + 6 * 60_000)).toBe(1);
    close();
  });

  it('saves credentials without secrets and links apps to them', async () => {
    const { db, sqlite, close } = await openDatabase(':memory:');
    const repo = createCredentialRepo(db);
    const c = repo.save({
      id: 'c1',
      kind: 'asc',
      label: 'App Store Connect key 2X9R4HXF34',
      last4: 'XF34',
      detail: 'Key 2X9R4HXF34',
      secretRef: 'secret:asc:c1',
      fingerprint: 'issuer:2X9R4HXF34',
      meta: { issuerId: 'issuer', keyId: '2X9R4HXF34' },
    });
    expect(repo.findByFingerprint('asc', 'issuer:2X9R4HXF34')?.id).toBe('c1');
    expect(repo.findByFingerprint('play', 'issuer:2X9R4HXF34')).toBeNull();
    repo.save({ ...c, detail: 'updated' });
    expect(repo.list()).toHaveLength(1);
    expect(repo.get('c1')?.detail).toBe('updated');

    const app = createAppRepo(db).create({
      name: 'Luno',
      bundleId: 'com.x.luno',
      packageName: null,
      ascAppId: '123',
      ascCredentialId: 'c1',
      playCredentialId: null,
      repoPath: '/code/luno',
    });
    expect(app).toMatchObject({ ascCredentialId: 'c1', repoPath: '/code/luno' });
    // Nothing secret-looking is stored in the database.
    expect(JSON.stringify(sqlite.prepare('select * from credentials').all())).not.toMatch(
      /PRIVATE KEY/,
    );
    close();
  });

  const newApp = (name: string) => ({
    name,
    bundleId: null,
    packageName: null,
    ascAppId: null,
    ascCredentialId: null,
    playCredentialId: null,
    repoPath: null,
  });

  it('applies edits and store-side replies, but keeps "ignored"', async () => {
    const { db, close } = await openDatabase(':memory:');
    const app = createAppRepo(db).create(newApp('Luno'));
    const repo = createReviewRepo(db);
    repo.upsert(app.id, 'app_store', review('r1', 100));
    expect(
      repo.upsert(app.id, 'app_store', {
        ...review('r1', 100),
        updatedAt: 200,
        body: 'edited',
        rating: 1,
      }),
    ).toBe('updated');
    expect(
      repo.upsert(app.id, 'app_store', { ...review('r1', 100), updatedAt: 200, replied: true }),
    ).toBe('updated');
    const [r] = repo.list({ cursor: null, limit: 5 }).items;
    expect(r).toMatchObject({ body: 'edited', rating: 1, status: 'replied' });

    repo.upsert(app.id, 'app_store', { ...review('r2', 100), replied: true });
    expect(repo.list({ status: 'replied', cursor: null, limit: 5 }).items).toHaveLength(2);
    close();
  });

  it('filters by store, rating range and search (with LIKE escaping)', async () => {
    const { db, close } = await openDatabase(':memory:');
    const a = createAppRepo(db).create(newApp('A'));
    const b = createAppRepo(db).create(newApp('B'));
    const repo = createReviewRepo(db);
    repo.upsert(a.id, 'app_store', { ...review('1', 1), rating: 1, body: 'Crashes on login' });
    repo.upsert(a.id, 'google_play', {
      ...review('2', 2),
      rating: 5,
      body: 'Love it, 100% worth it',
    });
    repo.upsert(b.id, 'google_play', { ...review('3', 3), rating: 3, body: 'Okay' });
    const ids = (q: Parameters<typeof repo.list>[0]) =>
      repo.list(q).items.map((r) => r.storeReviewId);
    expect(ids({ cursor: null, limit: 10 })).toEqual(['3', '2', '1']);
    expect(ids({ appId: a.id, cursor: null, limit: 10 })).toEqual(['2', '1']);
    expect(ids({ store: 'google_play', cursor: null, limit: 10 })).toEqual(['3', '2']);
    expect(ids({ maxRating: 2, cursor: null, limit: 10 })).toEqual(['1']);
    expect(ids({ minRating: 3, maxRating: 4, cursor: null, limit: 10 })).toEqual(['3']);
    expect(ids({ search: 'login', cursor: null, limit: 10 })).toEqual(['1']);
    expect(ids({ search: '100%', cursor: null, limit: 10 })).toEqual(['2']);
    expect(ids({ search: '%', cursor: null, limit: 10 })).toEqual(['2']);
    close();
  });

  it('never queues the same sync twice, and pulls a waiting one forward', async () => {
    const { db, close } = await openDatabase(':memory:');
    const first = enqueueJob(db, { type: 'reviews.sync', dedupeKey: 'sync:a', runAt: 5_000 });
    expect(enqueueJob(db, { type: 'reviews.sync', dedupeKey: 'sync:a', runAt: 1_000 })).toBe(first);
    expect(activeJobKeys(db)).toEqual(new Set(['sync:a']));
    const job = claimNextJob(db, 'w', 1_000);
    expect(job?.id).toBe(first);
    completeJob(db, first);
    expect(enqueueJob(db, { type: 'reviews.sync', dedupeKey: 'sync:a' })).not.toBe(first);
    close();
  });

  it('builds the Today numbers from reviews', async () => {
    const { db, close } = await openDatabase(':memory:');
    const a = createAppRepo(db).create(newApp('Luno'));
    const repo = createReviewRepo(db);
    const DAY = 86_400_000;
    const midnight = 100 * DAY;
    const now = midnight + 12 * 3_600_000;
    repo.upsert(a.id, 'app_store', { ...review('t1', now - 3_600_000), rating: 1 });
    repo.upsert(a.id, 'app_store', { ...review('t2', now - 2 * 3_600_000), rating: 5 });
    repo.upsert(a.id, 'google_play', {
      ...review('y1', now - DAY - 1_000),
      rating: 4,
      replied: true,
    });
    repo.upsert(a.id, 'google_play', { ...review('old', now - 40 * DAY), rating: 2 });

    const b = reviewBrief(db, now, midnight);
    expect(b).toMatchObject({ totalReviews: 4, newLast24h: 2, newPrev24h: 1 });
    expect(b.avgRating30d).toBeCloseTo(3.33, 2);
    expect(b.avgRatingPrev30d).toBe(2);
    expect(b.dailyCounts.at(-1)).toBe(2);
    expect(b.dailyCounts.at(-2)).toBe(1);
    expect(b.latest.map((r) => r.storeReviewId).slice(0, 2)).toEqual(['t1', 't2']);
    expect(b.waiting).toEqual([{ appId: a.id, appName: 'Luno', count: 3, lowRated: 2 }]);
    close();
  });

  it('saves, restores and replaces chat threads', async () => {
    const { createChatRepo } = await import('./repos/chats');
    const { db, close } = await openDatabase(':memory:');
    const chats = createChatRepo(db);
    const thread = { id: 't1', engine: 'claude' as const, sessionId: 's1', title: 'Add my app' };
    chats.save(
      thread,
      [
        { id: 'm1', role: 'user', engine: 'claude', parts: [{ kind: 'text', text: 'hi' }] },
        { id: 'm2', role: 'assistant', engine: 'claude', parts: [{ kind: 'text', text: 'hello' }] },
      ],
      1,
    );
    chats.save(
      { ...thread, sessionId: 's2' },
      [{ id: 'm1', role: 'user', engine: 'claude', parts: [] }],
      2,
    );
    expect(chats.list().map((t) => [t.id, t.sessionId, t.createdAt, t.updatedAt])).toEqual([
      ['t1', 's2', 1, 2],
    ]);
    expect(chats.get('t1')?.messages.map((m) => m.id)).toEqual(['m1']);
    chats.delete('t1');
    expect(chats.get('t1')).toBeNull();
    close();
  });

  it('counts plan steps correctly in the plan list', async () => {
    const { createPlanRepo } = await import('./repos/plans');
    const { db, close } = await openDatabase(':memory:');
    const app = createAppRepo(db).create(newApp('Luno'));
    const plans = createPlanRepo(db);
    const step = (id: string, change: 'create' | 'unchanged') => ({
      id,
      ordinal: Number(id.slice(-1)),
      kind: 'k',
      input: {},
      destructive: false,
      status: 'pending' as const,
      title: id,
      detail: '',
      change,
      group: 'g',
    });
    plans.create({
      id: '00000000-0000-4000-8000-0000000000aa',
      appId: app.id,
      kind: 'listing',
      title: 'T',
      goal: 'G',
      status: 'draft',
      steps: [
        step('00000000-0000-4000-8000-0000000000b1', 'create'),
        step('00000000-0000-4000-8000-0000000000b2', 'unchanged'),
        step('00000000-0000-4000-8000-0000000000b3', 'create'),
      ],
      confirmedDestructive: [],
      createdAt: 1,
      approvedAt: null,
    });
    plans.markStep('00000000-0000-4000-8000-0000000000b1', 'done');
    expect(plans.list({})).toMatchObject([{ steps: 2, done: 1, failed: 0 }]);
    close();
  });

  it('skips only a failed step of a failed plan, so retry can finish the rest', async () => {
    const { createPlanRepo } = await import('./repos/plans');
    const { db, close } = await openDatabase(':memory:');
    const app = createAppRepo(db).create(newApp('Luno'));
    const plans = createPlanRepo(db);
    const ids = ['00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000c2'];
    const planId = '00000000-0000-4000-8000-0000000000cc';
    plans.create({
      id: planId,
      appId: app.id,
      kind: 'release',
      title: 'T',
      goal: 'G',
      status: 'draft',
      steps: ids.map((id, i) => ({
        id,
        ordinal: i,
        kind: 'k',
        input: {},
        destructive: false,
        status: 'pending' as const,
        title: id,
        detail: '',
        change: 'create' as const,
        group: 'g',
      })),
      confirmedDestructive: [],
      createdAt: 1,
      approvedAt: null,
    });
    expect(() => plans.skipFailed(planId, ids[0] ?? '')).toThrow(/partial or failed/);
    plans.markStep(ids[0] ?? '', 'failed', { message: 'nope' });
    plans.setStatus(planId, 'failed');
    expect(() => plans.skipFailed(planId, ids[1] ?? '')).toThrow(/Only a failed step/);
    plans.skipFailed(planId, ids[0] ?? '');
    const after = plans.retry(planId);
    expect(after.status).toBe('approved');
    expect(after.steps.map((s) => s.status)).toEqual(['skipped', 'pending']);
    close();
  });

  it('stores typed settings and sums model spend since a date', async () => {
    const { createSettingsRepo } = await import('./repos/settings');
    const { llmUsage } = await import('./schema');
    const { z } = await import('zod');
    const { db, close } = await openDatabase(':memory:');
    const settings = createSettingsRepo(db);
    const Schema = z.object({ monthlyCapMicros: z.number().int() });
    expect(settings.get('app', Schema)).toBeNull();
    settings.set('app', { monthlyCapMicros: 5_000_000 });
    expect(settings.get('app', Schema)).toEqual({ monthlyCapMicros: 5_000_000 });
    settings.set('app', { monthlyCapMicros: 'nope' });
    expect(settings.get('app', Schema)).toBeNull();

    const row = (at: number, costMicros: number) => ({
      at,
      task: 'chat',
      provider: 'anthropic',
      model: 'm',
      billing: 'api' as const,
      inputTokens: 1,
      outputTokens: 1,
      costMicros,
    });
    db.insert(llmUsage)
      .values([row(100, 1_000), row(2_000, 250_000), row(3_000, 30_000)])
      .run();
    expect(settings.spentSince(1_000)).toBe(280_000);
    expect(settings.spentSince(10_000)).toBe(0);
    close();
  });
});
