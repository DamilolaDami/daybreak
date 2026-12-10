import { describe, expect, it } from 'vitest';
import type { StepExecutor } from '@daybreak/agent';
import { STORE_PAGE_STEP } from '@daybreak/contracts';
import type { AscHttp } from '@daybreak/connector-app-store-connect';
import { storePageExecutors } from './store-page-executors';

const ctx = { idempotencyKey: 'k' } as Parameters<StepExecutor>[1];
const executors = (http: AscHttp) =>
  storePageExecutors(
    (fn): StepExecutor =>
      async (i) =>
        fn(http, i),
    '123',
  );

describe('store page executors', () => {
  it('creates an in-app event and its text', async () => {
    const posts: string[] = [];
    const http: AscHttp = {
      get: async () => ({ data: [] }),
      getOrNull: async () => null,
      post: async (path) => {
        posts.push(path);
        return { data: { type: 'appEvents', id: 'e1' } };
      },
      patch: async () => ({ data: null }),
    };
    await expect(
      executors(http)[STORE_PAGE_STEP.event]?.(
        {
          referenceName: 'Spring',
          badge: 'CHALLENGE',
          purpose: 'ATTRACT_NEW_USERS',
          priority: 'NORMAL',
          purchaseRequirement: 'NO_COST_ASSOCIATED',
          primaryLocale: 'en-US',
          schedule: {
            territories: ['USA'],
            publishStart: '2027-03-01T00:00:00Z',
            eventStart: '2027-03-02T00:00:00Z',
            eventEnd: '2027-03-09T00:00:00Z',
          },
          localizations: [
            {
              locale: 'en-US',
              name: 'Spring',
              shortDescription: 'Run',
              longDescription: 'Run more.',
            },
          ],
        },
        ctx,
      ),
    ).resolves.toEqual({ eventId: 'e1', created: true, locales: 1 });
    expect(posts).toEqual(['/v1/appEvents', '/v1/appEventLocalizations']);
  });

  it('rejects malformed step input before calling the store', async () => {
    const http = {} as AscHttp;
    await expect(
      executors(http)[STORE_PAGE_STEP.event]?.({ referenceName: 'x', badge: 'NOPE' }, ctx),
    ).rejects.toThrow();
    await expect(
      executors(http)[STORE_PAGE_STEP.promote]?.({ testId: 't1' }, ctx),
    ).rejects.toThrow();
    await expect(
      executors(http)[STORE_PAGE_STEP.testState]?.({ testId: 't1', started: 'yes' }, ctx),
    ).rejects.toThrow();
  });
});
