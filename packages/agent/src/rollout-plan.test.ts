import { describe, expect, it } from 'vitest';
import type { Rollouts } from '@daybreak/contracts';
import { buildRolloutPlan, ROLLOUT_STEP } from './rollout-plan';

const APP = '00000000-0000-4000-8000-000000000001';
const state: Rollouts = {
  appStore: {
    phasedReleaseId: 'pr1',
    versionString: '2.9.0',
    appStoreState: 'READY_FOR_SALE',
    state: 'ACTIVE',
    currentDayNumber: 3,
    percent: 5,
    startDate: null,
  },
  googlePlay: [
    { name: '2.9.0', versionCodes: ['290'], status: 'inProgress', userFraction: 0.2 },
    { name: '2.8.1', versionCodes: ['281'], status: 'completed', userFraction: null },
  ],
};
const build = (changes: Parameters<typeof buildRolloutPlan>[0]['changes']) =>
  buildRolloutPlan({ appId: APP, appName: 'Fernly', state, changes });

describe('buildRolloutPlan', () => {
  it('pauses and halts without a second confirmation', () => {
    const plan = build([
      { store: 'app_store', action: 'pause' },
      { store: 'google_play', action: 'halt' },
    ]);
    expect(plan.kind).toBe('rollout');
    expect(plan.steps.map((s) => [s.kind, s.input, s.destructive])).toEqual([
      [ROLLOUT_STEP.appStore, { versionString: '2.9.0', state: 'PAUSED' }, false],
      [
        ROLLOUT_STEP.googlePlay,
        { track: 'production', versionCodes: ['290'], target: { status: 'halted' } },
        false,
      ],
    ]);
    expect(plan.steps[0]?.title).toBe('Pause the phased release of 2.9.0');
    expect(plan.steps[1]?.detail).toContain('Rolling out at 20%');
  });

  it('needs a second confirmation to complete or widen a rollout', () => {
    const plan = build([
      { store: 'app_store', action: 'complete' },
      { store: 'google_play', action: 'set_fraction', userFraction: 0.5 },
    ]);
    expect(plan.steps.map((s) => s.destructive)).toEqual([true, true]);
    const narrower = build([{ store: 'google_play', action: 'set_fraction', userFraction: 0.1 }]);
    expect(narrower.steps[0]?.destructive).toBe(false);
  });

  it('skips a change that is already in place and refuses what isn’t there', () => {
    expect(build([{ store: 'app_store', action: 'resume' }]).steps[0]).toMatchObject({
      change: 'unchanged',
      status: 'skipped',
      destructive: false,
    });
    expect(() =>
      buildRolloutPlan({
        appId: APP,
        appName: 'Fernly',
        state: { appStore: null, googlePlay: null },
        changes: [{ store: 'google_play', action: 'halt' }],
      }),
    ).toThrow(/isn’t connected to Google Play/);
    expect(() => build([{ store: 'google_play', action: 'set_fraction' }])).toThrow(
      /needs userFraction/,
    );
    expect(() => build([{ store: 'google_play', action: 'halt', versionCodes: ['281'] }])).toThrow(
      /no staged Google Play rollout/,
    );
  });
});
