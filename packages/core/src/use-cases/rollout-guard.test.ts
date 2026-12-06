import { describe, expect, it } from 'vitest';
import type { CrashIssue, Rollouts } from '@daybreak/contracts';
import { judgeRollouts, type VitalsPoint } from './rollout-guard';

const play = (status: 'inProgress' | 'completed' | 'halted' = 'inProgress'): Rollouts => ({
  appStore: null,
  googlePlay: [{ name: '2.4', versionCodes: ['240'], status, userFraction: 0.2 }],
});
const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
const series = (code: string, rate: number, users = 1000): VitalsPoint[] =>
  days.map((date) => ({ date, versionCode: code, rate, distinctUsers: users }));

describe('judgeRollouts', () => {
  it('halts a staged Play release whose crash rate jumped past Google’s threshold', () => {
    const [alarm] = judgeRollouts({
      rollouts: play(),
      vitals: { crash: [...series('230', 0.004), ...series('240', 0.021)], anr: [] },
      crashes: [],
    });
    expect(alarm).toMatchObject({
      store: 'google_play',
      key: 'google_play:240',
      change: { store: 'google_play', action: 'halt', versionCodes: ['240'] },
    });
    expect(alarm?.reason).toContain('2.10%, up from 0.40%');
  });

  it('stays quiet for small samples, finished rollouts, or a rate no worse than before', () => {
    const jump = { crash: [...series('230', 0.004), ...series('240', 0.03, 20)], anr: [] };
    expect(judgeRollouts({ rollouts: play(), vitals: jump, crashes: [] })).toEqual([]);
    const big = { crash: [...series('230', 0.004), ...series('240', 0.03)], anr: [] };
    expect(judgeRollouts({ rollouts: play('completed'), vitals: big, crashes: [] })).toEqual([]);
    const same = { crash: [...series('230', 0.015), ...series('240', 0.016)], anr: [] };
    expect(judgeRollouts({ rollouts: play(), vitals: same, crashes: [] })).toEqual([]);
  });

  it('flags ANR spikes too', () => {
    const [alarm] = judgeRollouts({
      rollouts: play(),
      vitals: { crash: [], anr: [...series('230', 0.001), ...series('240', 0.009)] },
      crashes: [],
    });
    expect(alarm?.reason).toContain('ANR rate');
  });

  it('pauses an App Store phased release when a crash started with that version', () => {
    const rollouts: Rollouts = {
      appStore: {
        phasedReleaseId: 'p1',
        versionString: '2.4.0',
        appStoreState: 'READY_FOR_SALE',
        state: 'ACTIVE',
        currentDayNumber: 2,
        percent: 2,
        startDate: null,
      },
      googlePlay: null,
    };
    const crash = (release: string | null, signal: CrashIssue['signal']) =>
      ({ status: 'unresolved', signal, release, events24h: 140, shortId: 'FERN-9' }) as CrashIssue;
    expect(
      judgeRollouts({ rollouts, vitals: null, crashes: [crash('com.fernly@2.4.0+51', 'spike')] }),
    ).toMatchObject([{ store: 'app_store', change: { store: 'app_store', action: 'pause' } }]);
    expect(
      judgeRollouts({
        rollouts,
        vitals: null,
        crashes: [crash('2.4.01', 'spike'), crash('2.4.0', 'steady')],
      }),
    ).toEqual([]);
  });
});
