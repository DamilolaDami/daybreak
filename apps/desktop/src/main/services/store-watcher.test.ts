import { describe, expect, it, vi } from 'vitest';
import type { App, AppEvent, Plan, StoreTransition } from '@daybreak/contracts';
import { makeStoreWatcher } from './store-watcher';

const APP = '00000000-0000-4000-8000-0000000000a1';
const app = { id: APP, name: 'EatWise', ascCredentialId: 'c1', ascAppId: '123' } as App;
const processed: StoreTransition = {
  kind: 'build_processed',
  appId: APP,
  buildId: 'b118',
  version: '2.1.0',
  buildNumber: '118',
};

function setup(
  transitions: StoreTransition[],
  opts: { claim?: boolean; draft?: () => Promise<Plan | null> } = {},
) {
  const events: AppEvent[] = [];
  const draftRelease = vi.fn(opts.draft ?? (async () => ({ id: 'plan-1' }) as Plan));
  const warn = vi.fn();
  const w = makeStoreWatcher({
    listApps: async () => [app, { id: 'x', name: 'Play only' } as App],
    readStatus: async () => ({ builds: [], versions: [] }),
    record: async () => transitions,
    claimDraft: async () => opts.claim ?? true,
    draftRelease,
    emit: (e) => void events.push(e),
    warn,
  });
  return { w, events, draftRelease, warn };
}

describe('store status watcher', () => {
  it('drafts a release plan when a build finishes processing', async () => {
    const { w, events, draftRelease } = setup([processed]);
    await w.tick();
    expect(draftRelease).toHaveBeenCalledWith(APP, { id: 'b118', version: '2.1.0' });
    expect(events).toEqual([{ type: 'store.changed', transition: processed, planId: 'plan-1' }]);
  });

  it('drafts each build once, and still announces it', async () => {
    const { w, events, draftRelease } = setup([processed], { claim: false });
    await w.tick();
    expect(draftRelease).not.toHaveBeenCalled();
    expect(events).toEqual([{ type: 'store.changed', transition: processed, planId: null }]);
  });

  it('announces the build even when no plan can be drafted', async () => {
    const { w, events, warn } = setup([processed], {
      draft: async () => {
        throw new Error('Build 2.1.0 (118) has no export compliance answer.');
      },
    });
    await w.tick();
    expect(events[0]).toMatchObject({ type: 'store.changed', planId: null });
    expect(warn).toHaveBeenCalledOnce();
  });

  it('passes App Review moves straight through', async () => {
    const t: StoreTransition = {
      kind: 'review',
      appId: APP,
      versionId: 'v1',
      versionString: '2.1.0',
      from: 'in_review',
      to: 'rejected',
    };
    const { w, events } = setup([t]);
    await w.tick();
    expect(events).toEqual([{ type: 'store.changed', transition: t, planId: null }]);
  });

  it('ignores a worker reply that is not a list of transitions', async () => {
    const { w, events, warn } = setup([{ kind: 'nope' } as never]);
    await w.tick();
    expect(events).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
  });
});
