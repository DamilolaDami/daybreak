import { describe, expect, it } from 'vitest';
import { AppEventSchema } from './events';
import { contract } from './ipc';
import { StoreStatusSnapshotSchema } from './store-status';

describe('store status contracts', () => {
  it('round-trips a store.changed event', () => {
    const e = {
      type: 'store.changed',
      transition: {
        kind: 'review',
        appId: 'a',
        versionId: 'v',
        versionString: '2.1',
        from: 'in_review',
        to: 'rejected',
      },
      planId: null,
    } as const;
    expect(AppEventSchema.parse(e)).toEqual(e);
    expect(
      AppEventSchema.safeParse({ ...e, transition: { ...e.transition, to: 'gone' } }).success,
    ).toBe(false);
  });

  it('defaults drafted builds on an older snapshot', () => {
    const s = StoreStatusSnapshotSchema.parse({
      appId: 'a',
      checkedAt: 1,
      builds: [],
      versions: [],
    });
    expect(s.drafted).toEqual([]);
  });

  it('validates the new IPC inputs at the boundary', () => {
    expect(contract['changes.list'].input.safeParse({ appId: 'nope', days: 30 }).success).toBe(
      false,
    );
    expect(
      contract['changes.list'].input.safeParse({
        appId: '00000000-0000-4000-8000-0000000000a1',
        days: 400,
      }).success,
    ).toBe(false);
    expect(contract['plans.revert'].input.safeParse({ planId: 'x' }).success).toBe(false);
    expect(contract['recap.latest'].output.parse(null)).toBeNull();
  });
});
