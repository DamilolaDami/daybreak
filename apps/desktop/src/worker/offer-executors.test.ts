import { describe, expect, it } from 'vitest';
import type { StepExecutor } from '@daybreak/agent';
import { OFFER_STEP } from '@daybreak/contracts';
import type { AscHttp } from '@daybreak/connector-app-store-connect';
import { offerExecutors } from './offer-executors';

const ctx = { idempotencyKey: 'k' } as Parameters<StepExecutor>[1];
const executors = (http: AscHttp) =>
  offerExecutors(
    (fn): StepExecutor =>
      async (i) =>
        fn(http, i),
    '123',
  );

describe('offer executors', () => {
  it('creates a product page test and its treatment', async () => {
    const posts: { path: string; doc: unknown }[] = [];
    const http: AscHttp = {
      get: async () => ({ data: [] }),
      getOrNull: async () => null,
      post: async (path, doc) => {
        posts.push({ path, doc });
        return { data: { type: 'appStoreVersionExperiments', id: 'e1' } };
      },
      patch: async () => ({ data: null }),
    };
    await expect(
      executors(http)[OFFER_STEP.pageTest]?.(
        { name: 'Icons', trafficProportion: 30, treatments: [{ name: 'Dark' }] },
        ctx,
      ),
    ).resolves.toEqual({ testId: 'e1', treatmentsAdded: 1 });
    expect(posts.map((p) => p.path)).toEqual([
      '/v2/appStoreVersionExperiments',
      '/v1/appStoreVersionExperimentTreatments',
    ]);
  });

  it('rejects malformed step input before calling the store', async () => {
    const http = {} as AscHttp;
    await expect(
      executors(http)[OFFER_STEP.code]?.({ productId: 'p', name: 'x' }, ctx),
    ).rejects.toThrow();
    await expect(
      executors(http)[OFFER_STEP.winBack]?.({ offerId: 'has space' }, ctx),
    ).rejects.toThrow();
  });
});
