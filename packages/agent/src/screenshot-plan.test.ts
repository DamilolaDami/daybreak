import { describe, expect, it } from 'vitest';
import { buildAnalyticsPlan } from './aso-plan';
import { buildScreenshotPlan, SHOT_STEP, type ShotTarget } from './screenshot-plan';

const base = {
  appId: '00000000-0000-4000-8000-0000000000a1',
  appName: 'EatWise',
  versionString: '2.1',
  editable: true,
  locale: 'en-US',
  localizationId: 'L1',
  displayType: 'APP_IPHONE_67',
  label: 'iPhone 6.9″',
  current: [
    { id: 'a', fileName: 'a.png' },
    { id: 'b', fileName: 'b.png' },
    { id: 'c', fileName: 'c.png' },
  ],
};
const fresh: ShotTarget = {
  kind: 'new',
  stagedId: 'f'.repeat(64),
  fileName: 'new.png',
  md5: 'm'.repeat(32),
  size: 2048,
  width: 1290,
  height: 2796,
  warning: null,
};
const keep = (id: string): ShotTarget => ({ kind: 'existing', id, fileName: `${id}.png` });

describe('screenshot plans', () => {
  it('deletes, uploads, then reorders, and marks deletes destructive', () => {
    const p = buildScreenshotPlan({ ...base, next: [fresh, keep('c'), keep('a')] });
    expect(p.steps.map((s) => s.kind)).toEqual([
      SHOT_STEP.remove,
      SHOT_STEP.upload,
      SHOT_STEP.order,
    ]);
    expect(p.steps[0]).toMatchObject({ destructive: true, input: { screenshotId: 'b' } });
    expect(p.steps[2]?.input).toMatchObject({
      order: [{ md5: 'm'.repeat(32) }, { id: 'c' }, { id: 'a' }],
    });
  });

  it('skips the reorder when new files simply go at the end', () => {
    const p = buildScreenshotPlan({ ...base, next: [keep('a'), keep('b'), keep('c'), fresh] });
    expect(p.steps.map((s) => s.kind)).toEqual([SHOT_STEP.upload]);
  });

  it('refuses a version that can’t be edited, too many shots, or nothing to do', () => {
    expect(() => buildScreenshotPlan({ ...base, editable: false, next: [] })).toThrow(
      /being prepared/,
    );
    expect(() => buildScreenshotPlan({ ...base, next: Array(11).fill(fresh) })).toThrow(/10/);
    expect(() => buildScreenshotPlan({ ...base, next: [keep('a'), keep('b'), keep('c')] })).toThrow(
      /Nothing/,
    );
    expect(() => buildScreenshotPlan({ ...base, next: [keep('zzz')] })).toThrow(/no longer/);
  });

  it('turns analytics on with one step, skipped when it is already on', () => {
    const on = buildAnalyticsPlan({
      appId: base.appId,
      appName: 'EatWise',
      ascAppId: '123',
      alreadyOn: false,
    });
    expect(on.steps).toMatchObject([
      { kind: 'asc.analytics.enable', status: 'pending', input: { ascAppId: '123' } },
    ]);
    const already = buildAnalyticsPlan({
      appId: base.appId,
      appName: 'EatWise',
      ascAppId: '123',
      alreadyOn: true,
    });
    expect(already.steps[0]?.status).toBe('skipped');
  });
});
