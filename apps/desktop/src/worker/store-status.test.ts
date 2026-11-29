import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import type { App } from '@daybreak/contracts';
import type { SettingsRepo } from '@daybreak/db';
import { currentRejections, markDrafted, recordStoreStatus } from './store-status';

const APP = '00000000-0000-4000-8000-0000000000a1';

function setup() {
  const values = new Map<string, unknown>();
  const settings = {
    get<T>(key: string, schema: z.ZodType<T>): T | null {
      const v = values.get(key);
      return v === undefined ? null : schema.parse(v);
    },
    set: (key: string, value: unknown) => void values.set(key, value),
  } as unknown as SettingsRepo;
  let now = 1_000;
  const deps = { settings, apps: { list: () => [{ id: APP } as App] }, now: () => now };
  const record = (state: string, processing = 'VALID') => {
    now += 1_000;
    return recordStoreStatus(
      {
        appId: APP,
        read: {
          builds: [
            {
              id: 'b1',
              version: '2.1',
              buildNumber: '1',
              processingState: processing,
              uploadedAt: 1,
            },
          ],
          versions: [{ id: 'v1', versionString: '2.1', state }],
        },
      },
      deps,
    );
  };
  return { deps, record };
}

describe('store status in the worker', () => {
  it('keeps the snapshot between reads and reports only what moved', () => {
    const { deps, record } = setup();
    expect(record('PREPARE_FOR_SUBMISSION', 'PROCESSING')).toEqual([]);
    expect(record('PREPARE_FOR_SUBMISSION').map((t) => t.kind)).toEqual(['build_processed']);
    expect(record('REJECTED')).toMatchObject([{ kind: 'review', to: 'rejected' }]);
    expect(currentRejections(deps)).toMatchObject([{ appId: APP, versionString: '2.1' }]);
    record('WAITING_FOR_REVIEW');
    expect(currentRejections(deps)).toEqual([]);
  });

  it('claims a build for drafting once', () => {
    const { deps, record } = setup();
    expect(markDrafted({ appId: APP, buildId: 'b1' }, deps)).toEqual({ first: false });
    record('PREPARE_FOR_SUBMISSION');
    expect(markDrafted({ appId: APP, buildId: 'b1' }, deps)).toEqual({ first: true });
    expect(markDrafted({ appId: APP, buildId: 'b1' }, deps)).toEqual({ first: false });
    // The drafted list survives the next read.
    record('PREPARE_FOR_SUBMISSION');
    expect(markDrafted({ appId: APP, buildId: 'b1' }, deps)).toEqual({ first: false });
  });

  it('refuses a malformed read from main', () => {
    const { deps } = setup();
    expect(() => recordStoreStatus({ appId: APP, read: { builds: 'x' } }, deps)).toThrow();
  });
});
