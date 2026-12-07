import { describe, expect, it, vi } from 'vitest';
import { SHIP_STEP } from '@daybreak/contracts';
import { shipExecutors, type ShipDeps } from './ship-executors';

const asc = vi.hoisted(() => ({
  readBuilds: vi.fn(),
  setExportCompliance: vi.fn(),
  attachBuildToVersion: vi.fn(),
}));
const play = vi.hoisted(() => ({ releaseToProduction: vi.fn() }));
vi.mock('@daybreak/connector-app-store-connect', () => asc);
vi.mock('@daybreak/connector-google-play', () => play);

const UPLOAD = '00000000-0000-4000-8000-000000000001';
const ctx = { idempotencyKey: 'k' };
const attachInput = {
  versionString: '1.2.0',
  uploadStepId: UPLOAD,
  usesNonExemptEncryption: false,
  expectedCurrentBuildId: null,
  waitMinutes: 5,
};

function setup(result: unknown) {
  let t = 0;
  const deps: ShipDeps = {
    ascAppId: 'asc1',
    asc: async () => ({}) as never,
    play: async () => ({ http: {} as never, pkg: 'com.example' }),
    stepResult: (id) => (id === UPLOAD ? result : undefined),
    sleep: async (ms) => {
      t += ms;
    },
    now: () => t,
  };
  return shipExecutors(deps);
}

const build = (processingState: string) => ({
  id: 'b42',
  buildNumber: '42',
  version: '1.2.0',
  processingState,
  usesNonExemptEncryption: null,
});

describe('ship attach', () => {
  it('waits for processing, sets compliance, then attaches', async () => {
    asc.readBuilds.mockReset();
    asc.readBuilds
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([build('PROCESSING')])
      .mockResolvedValueOnce([build('VALID')]);
    asc.attachBuildToVersion.mockResolvedValue({ changed: true });
    const ex = setup({ uploaded: true, note: '', version: '1.2.0', buildNumber: '42' });
    await expect(ex[SHIP_STEP.attach]?.(attachInput, ctx)).resolves.toMatchObject({
      changed: true,
      buildId: 'b42',
    });
    expect(asc.readBuilds).toHaveBeenCalledTimes(3);
    expect(asc.setExportCompliance).toHaveBeenCalledWith(
      {},
      { buildId: 'b42', usesNonExemptEncryption: false },
    );
    expect(asc.attachBuildToVersion).toHaveBeenCalledWith({}, 'asc1', {
      versionString: '1.2.0',
      buildId: 'b42',
      expectedCurrentBuildId: null,
    });
  });

  it('refuses a build of another version', async () => {
    const ex = setup({ uploaded: true, note: '', version: '1.1.0', buildNumber: '42' });
    await expect(ex[SHIP_STEP.attach]?.(attachInput, ctx)).rejects.toThrow(/version 1\.1\.0/);
  });

  it('gives up with a retryable error after the wait', async () => {
    asc.readBuilds.mockReset();
    asc.readBuilds.mockResolvedValue([build('PROCESSING')]);
    const ex = setup({ uploaded: true, note: '', version: '1.2.0', buildNumber: '42' });
    await expect(ex[SHIP_STEP.attach]?.(attachInput, ctx)).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
    expect(asc.readBuilds).toHaveBeenCalledTimes(6); // minute 0 through 5
  });

  it('needs the upload step to have finished', async () => {
    const ex = setup(undefined);
    await expect(ex[SHIP_STEP.attach]?.(attachInput, ctx)).rejects.toThrow(/hasn’t finished/);
  });
});

describe('ship promote', () => {
  it('releases the uploaded version code to production', async () => {
    play.releaseToProduction.mockResolvedValue({ changed: true });
    const ex = setup({ uploaded: true, note: '', versionCode: 290 });
    await ex[SHIP_STEP.promote]?.({ uploadStepId: UPLOAD, userFraction: 0.1 }, ctx);
    expect(play.releaseToProduction).toHaveBeenCalledWith({}, 'com.example', {
      versionCodes: ['290'],
      userFraction: 0.1,
    });
  });
});
