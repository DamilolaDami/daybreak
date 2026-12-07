import { describe, expect, it } from 'vitest';
import { BUILD_UPLOAD_STEP, SHIP_STEP, type Readiness } from '@daybreak/contracts';
import { RELEASE_STEP, type ReleaseStateView } from './release-plan';
import { buildShipPlan } from './ship-plan';

const build = {
  argv: ['flutter', 'build', 'ipa'],
  cwd: '',
  timeoutMinutes: 45,
  artifact: 'build/ios/ipa',
  copyFiles: [],
};
const commit = { sha: 'a'.repeat(40), branch: 'main', subject: 'Add widgets' };
const base = { appId: 'app', appName: 'Tally', build, commit };

function state(over: Partial<ReleaseStateView> = {}): ReleaseStateView {
  return {
    version: null,
    text: null,
    review: null,
    otherOpenVersion: null,
    submittedForReview: false,
    released: true,
    ...over,
  };
}

const ready: Readiness = {
  version: { id: 'v1', versionString: '1.2.0', state: 'PREPARE_FOR_SUBMISSION', editable: true },
  checks: [],
  ready: true,
};

describe('buildShipPlan (App Store)', () => {
  it('creates, builds, attaches, sets What’s New and submits, in that order', () => {
    const plan = buildShipPlan({
      ...base,
      store: 'app_store',
      appStore: {
        versionString: '1.2.0',
        locale: 'en-US',
        whatsNew: 'Home screen widgets',
        usesNonExemptEncryption: false,
        submit: true,
        state: state(),
        readiness: null,
      },
    });
    expect(plan.kind).toBe('ship');
    expect(plan.steps.map((s) => s.kind)).toEqual([
      RELEASE_STEP.version,
      BUILD_UPLOAD_STEP,
      SHIP_STEP.attach,
      RELEASE_STEP.text,
      RELEASE_STEP.submit,
    ]);
    const upload = plan.steps[1];
    expect(plan.steps[2]?.input).toMatchObject({
      uploadStepId: upload?.id,
      versionString: '1.2.0',
      expectedCurrentBuildId: null,
    });
    expect(plan.steps.find((s) => s.kind === RELEASE_STEP.submit)?.destructive).toBe(true);
  });

  it('refuses to submit an update without What’s New', () => {
    expect(() =>
      buildShipPlan({
        ...base,
        store: 'app_store',
        appStore: {
          versionString: '1.2.0',
          locale: 'en-US',
          usesNonExemptEncryption: false,
          submit: true,
          state: state(),
          readiness: ready,
        },
      }),
    ).toThrow(/What’s New/);
  });

  it('stops before review when submit is false', () => {
    const plan = buildShipPlan({
      ...base,
      store: 'app_store',
      appStore: {
        versionString: '1.2.0',
        locale: 'en-US',
        usesNonExemptEncryption: true,
        submit: false,
        state: state(),
        readiness: null,
      },
    });
    expect(plan.steps.some((s) => s.kind === RELEASE_STEP.submit)).toBe(false);
    expect(plan.steps.some((s) => s.destructive)).toBe(false);
  });

  it('refuses while another version is open', () => {
    expect(() =>
      buildShipPlan({
        ...base,
        store: 'app_store',
        appStore: {
          versionString: '1.2.0',
          locale: 'en-US',
          usesNonExemptEncryption: false,
          submit: false,
          state: state({ otherOpenVersion: '1.1.9' }),
          readiness: null,
        },
      }),
    ).toThrow(/1\.1\.9/);
  });
});

describe('buildShipPlan (Google Play)', () => {
  it('uploads to internal testing, then releases to a share of production', () => {
    const plan = buildShipPlan({
      ...base,
      store: 'google_play',
      googlePlay: { rolloutPercent: 20, notes: 'Widgets' },
    });
    expect(plan.title).toBe('Ship Tally to Google Play (20% of users)');
    expect(plan.steps.map((s) => s.kind)).toEqual([BUILD_UPLOAD_STEP, SHIP_STEP.promote]);
    expect(plan.steps[1]).toMatchObject({
      destructive: true,
      input: { uploadStepId: plan.steps[0]?.id, userFraction: 0.2, notes: 'Widgets' },
    });
  });

  it('rejects a rollout share outside 1–100', () => {
    expect(() =>
      buildShipPlan({ ...base, store: 'google_play', googlePlay: { rolloutPercent: 0 } }),
    ).toThrow(/between 1 and 100/);
  });
});
