import { expect, it, vi } from 'vitest';
import { contract, DEFAULT_REVIEW_PREFERENCES } from '@daybreak/contracts';
import { buildReviewHandlers } from './reviews';

it('forwards validated review preferences and validates the worker reply', async () => {
  const worker = {
    call: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => DEFAULT_REVIEW_PREFERENCES),
  };
  const handlers = buildReviewHandlers(worker);
  const input = contract['reviews.setPreferences'].input.parse({
    ...DEFAULT_REVIEW_PREFERENCES,
    tone: 'Brief and kind',
  });
  expect(
    contract['reviews.setPreferences'].output.parse(
      await handlers['reviews.setPreferences'](input),
    ),
  ).toEqual(DEFAULT_REVIEW_PREFERENCES);
  expect(worker.call).toHaveBeenCalledWith('reviews.setPreferences', input);
  worker.call.mockResolvedValueOnce({ ...DEFAULT_REVIEW_PREFERENCES, engine: 'invalid' });
  await expect(handlers['reviews.preferences']({})).rejects.toThrow();
});
it('round-trips workflow channels without exposing a posting route', async () => {
  const worker = { call: vi.fn(async () => ({ ok: true })) };
  const handlers = buildReviewHandlers(worker);
  const q = contract['reviews.ignore'].input.parse({
    reviewId: '11111111-1111-4111-8111-111111111111',
    ignored: true,
  });
  expect(contract['reviews.ignore'].output.parse(await handlers['reviews.ignore'](q))).toEqual({
    ok: true,
  });
  expect(worker.call).toHaveBeenCalledWith('reviews.ignore', q);
  expect(Object.keys(handlers)).not.toContain('reviews.post');
  expect(
    contract['reviews.saveDraft'].input.safeParse({
      reviewId: q.reviewId,
      sourceKey: 'key',
      expectedVersion: -1,
      body: 'Hello',
    }).success,
  ).toBe(false);
});
