import { describe, expect, it } from 'vitest';
import { LOCALIZATION_STEP, type StepExecutor } from '@daybreak/agent';
import type { AscHttp } from '@daybreak/connector-app-store-connect';
import { localizationExecutors } from './localization-executors';

describe('localization executors', () => {
  it('creates a subscription locale through App Store Connect', async () => {
    const posts: { path: string; doc: unknown }[] = [];
    const http: AscHttp = {
      get: async () => ({ data: [] }),
      getOrNull: async () => null,
      post: async (path, doc) => (posts.push({ path, doc }), { data: null }),
      patch: async () => ({ data: null }),
    };
    const run = localizationExecutors(
      (fn): StepExecutor =>
        async (i) =>
          fn(http, i),
    )[LOCALIZATION_STEP.subscription];
    const ctx = { idempotencyKey: 'k' } as Parameters<StepExecutor>[1];
    await expect(
      run?.(
        { subscriptionId: 's1', locale: 'ja', after: { name: 'プロ' }, before: { name: null } },
        ctx,
      ),
    ).resolves.toEqual({ changed: true, created: true });
    expect(posts[0]?.path).toBe('/v1/subscriptionLocalizations');
  });

  it('rejects a step with a malformed input', async () => {
    const run = localizationExecutors(
      (fn): StepExecutor =>
        async (i) =>
          fn({} as AscHttp, i),
    )[LOCALIZATION_STEP.version];
    await expect(
      run?.({ locale: 'ja' }, { idempotencyKey: 'k' } as Parameters<StepExecutor>[1]),
    ).rejects.toThrow();
  });
});
