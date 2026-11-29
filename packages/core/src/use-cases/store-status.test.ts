import { describe, expect, it } from 'vitest';
import type { StoreStatusRead } from '@daybreak/contracts';
import { diffStoreStatus, rejectionsOf, reviewPhase } from './store-status';

const APP = 'app-1';
const build = (id: string, processingState: string, uploadedAt = 1_000) => ({
  id,
  version: '2.1.0',
  buildNumber: id.replace('b', ''),
  processingState,
  uploadedAt,
});
const read = (
  builds: StoreStatusRead['builds'],
  versions: StoreStatusRead['versions'] = [],
): StoreStatusRead => ({ builds, versions });
const v = (state: string, id = 'v1') => ({ id, versionString: '2.1.0', state });

describe('store status watcher', () => {
  it('only sets a baseline on the first read', () => {
    const { snapshot, transitions } = diffStoreStatus(
      APP,
      null,
      read([build('b1', 'VALID')], [v('REJECTED')]),
      5_000,
    );
    expect(transitions).toEqual([]);
    expect(snapshot.versions[0]).toMatchObject({ state: 'REJECTED', since: 5_000 });
  });

  it('reports a build that finished processing', () => {
    const first = diffStoreStatus(APP, null, read([build('b118', 'PROCESSING')]), 1_000).snapshot;
    const { transitions } = diffStoreStatus(APP, first, read([build('b118', 'VALID')]), 2_000);
    expect(transitions).toEqual([
      {
        kind: 'build_processed',
        appId: APP,
        buildId: 'b118',
        version: '2.1.0',
        buildNumber: '118',
      },
    ]);
  });

  it('reports a build uploaded and processed between two looks, but not old ones', () => {
    const first = diffStoreStatus(APP, null, read([build('b1', 'VALID', 100)]), 1_000).snapshot;
    const next = read([
      build('b2', 'VALID', 1_500),
      build('b1', 'VALID', 100),
      build('b0', 'VALID', 50),
    ]);
    const { transitions } = diffStoreStatus(APP, first, next, 2_000);
    expect(transitions.map((t) => t.kind === 'build_processed' && t.buildId)).toEqual(['b2']);
  });

  it('announces in review, approved and rejected, but not waiting', () => {
    let s = diffStoreStatus(APP, null, read([], [v('PREPARE_FOR_SUBMISSION')]), 1).snapshot;
    const seen: string[] = [];
    for (const [i, state] of [
      'WAITING_FOR_REVIEW',
      'IN_REVIEW',
      'REJECTED',
      'WAITING_FOR_REVIEW',
      'IN_REVIEW',
      'PENDING_DEVELOPER_RELEASE',
      'READY_FOR_SALE',
    ].entries()) {
      const r = diffStoreStatus(APP, s, read([], [v(state)]), 10 + i);
      s = r.snapshot;
      seen.push(...r.transitions.map((t) => (t.kind === 'review' ? t.to : t.kind)));
    }
    // Going live after "approved" stays quiet: the user already heard.
    expect(seen).toEqual(['in_review', 'rejected', 'in_review', 'approved']);
  });

  it('calls a jump from review straight to the App Store "live"', () => {
    const s = diffStoreStatus(APP, null, read([], [v('IN_REVIEW')]), 1).snapshot;
    const { transitions } = diffStoreStatus(APP, s, read([], [v('READY_FOR_SALE')]), 2);
    expect(transitions).toMatchObject([{ kind: 'review', from: 'in_review', to: 'live' }]);
  });

  it('keeps when a version entered its state, and carries drafted builds over', () => {
    const s1 = diffStoreStatus(APP, null, read([], [v('REJECTED')]), 100).snapshot;
    const s2 = diffStoreStatus(
      APP,
      { ...s1, drafted: ['b1'] },
      read([], [v('REJECTED')]),
      200,
    ).snapshot;
    expect(s2.versions[0]?.since).toBe(100);
    expect(s2.drafted).toEqual(['b1']);
    expect(rejectionsOf([s2])).toEqual([
      { appId: APP, versionId: 'v1', versionString: '2.1.0', state: 'REJECTED', since: 100 },
    ]);
  });

  it('maps Apple states to phases', () => {
    expect(reviewPhase('METADATA_REJECTED')).toBe('rejected');
    expect(reviewPhase('READY_FOR_DISTRIBUTION')).toBe('live');
    expect(reviewPhase('PREPARE_FOR_SUBMISSION')).toBeNull();
  });
});
