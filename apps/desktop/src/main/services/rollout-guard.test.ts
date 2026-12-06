import { expect, it, vi } from 'vitest';
import type { App, AppEvent, Plan, Rollouts } from '@daybreak/contracts';
import { makeRolloutGuard } from './rollout-guard';

const app = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Fernly',
  playCredentialId: 'c1',
  packageName: 'com.fernly',
} as App;
const rollouts: Rollouts = {
  appStore: null,
  googlePlay: [{ name: '2.4', versionCodes: ['240'], status: 'inProgress', userFraction: 0.1 }],
};
const days = ['2026-12-02', '2026-12-03', '2026-12-04'];
const vitals = {
  crash: days.flatMap((date) => [
    { date, versionCode: '230', rate: 0.003, distinctUsers: 5000 },
    { date, versionCode: '240', rate: 0.02, distinctUsers: 800 },
  ]),
  anr: [],
};

it('drafts one halt plan per bad release and announces it, without applying anything', async () => {
  const events: AppEvent[] = [];
  const seen = new Set<string>();
  const createPlan = vi.fn(async (p: Plan) => p);
  const guard = makeRolloutGuard({
    listApps: async () => [app],
    rollouts: async () => rollouts,
    vitals: async () => vitals,
    crashes: async () => {
      throw new Error('Sentry not linked');
    },
    claim: async (k) => !seen.has(k) && !!seen.add(k),
    createPlan,
    emit: (e) => events.push(e),
  });
  await guard.tick();
  await guard.tick();
  expect(createPlan).toHaveBeenCalledTimes(1);
  const plan = createPlan.mock.calls[0]?.[0];
  expect(plan).toMatchObject({ kind: 'rollout', status: 'draft' });
  expect(plan?.goal).toContain('Stop the rollout');
  expect(events).toEqual([
    expect.objectContaining({ type: 'rollout.alarm', store: 'google_play', planId: plan?.id }),
  ]);
});
