import { describe, expect, it } from 'vitest';
import type { Review } from '@daybreak/contracts';
import { buildReplyPlan, REPLY_STEP } from './reply-plan';

const APP = '00000000-0000-4000-8000-000000000001';
const r = (id: string, over: Partial<Review> = {}): Review => ({
  id,
  appId: APP,
  store: 'app_store',
  storeReviewId: `s-${id.slice(-1)}`,
  rating: 2,
  title: 'Logs me out',
  body: 'Every time I open it.',
  locale: 'en',
  territory: 'GBR',
  appVersion: '1.9.6',
  author: 'sam',
  createdAt: 1,
  status: 'new',
  ...over,
});
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

describe('buildReplyPlan', () => {
  it('makes one reply step per review and skips ones already replied', () => {
    const plan = buildReplyPlan({
      appId: APP,
      appName: 'EatWise',
      packageName: 'com.x',
      reviews: [r(id(1)), r(id(2), { status: 'replied', store: 'google_play' })],
      replies: [
        { reviewId: id(1), body: 'Sorry about that! Fixed in 2.0.' },
        { reviewId: id(2), body: 'Thanks!' },
      ],
    });
    expect(plan.title).toBe('Reply to 2 reviews of EatWise');
    expect(plan.steps.map((s) => [s.kind, s.change, s.title])).toEqual([
      [REPLY_STEP, 'create', 'Reply on the App Store'],
      [REPLY_STEP, 'unchanged', 'Already replied'],
    ]);
    expect(plan.steps[0]?.input).toMatchObject({
      store: 'app_store',
      storeReviewId: 's-1',
      body: 'Sorry about that! Fixed in 2.0.',
    });
    expect(plan.steps[0]?.group).toBe('★★☆☆☆  Logs me out — Every time I open it.');
  });

  it('enforces store limits and same-app plans', () => {
    expect(() =>
      buildReplyPlan({
        appId: APP,
        appName: 'E',
        packageName: 'com.x',
        reviews: [r(id(1), { store: 'google_play' })],
        replies: [{ reviewId: id(1), body: 'x'.repeat(351) }],
      }),
    ).toThrow(/limited to 350/);
    expect(() =>
      buildReplyPlan({
        appId: APP,
        appName: 'E',
        packageName: null,
        reviews: [r(id(1), { appId: id(9) })],
        replies: [{ reviewId: id(1), body: 'Hi there' }],
      }),
    ).toThrow(/same app/);
    expect(() =>
      buildReplyPlan({
        appId: APP,
        appName: 'E',
        packageName: null,
        reviews: [],
        replies: [{ reviewId: id(1), body: 'Hi there' }],
      }),
    ).toThrow(/No review/);
  });
});
