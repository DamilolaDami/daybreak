import { describe, expect, it } from 'vitest';
import { ReleaseSchema, type Build, type Readiness, type ReleaseInput } from '@daybreak/contracts';
import { BUILD_STEP } from './build-plan';
import { RELEASE_STEP, buildReleasePlan, type ReleaseStateView } from './release-plan';

const APP = '00000000-0000-4000-8000-000000000001';
const build: Build = {
  id: 'b1',
  buildNumber: '42',
  version: '1.1',
  uploadedAt: 1,
  expiresAt: null,
  expired: false,
  processingState: 'VALID',
  usesNonExemptEncryption: null,
  iconUrl: null,
  internalState: null,
  externalState: null,
  betaReviewState: null,
  betaGroupIds: [],
  appStoreVersionId: null,
  whatToTest: null,
};
const absent: ReleaseStateView = {
  version: null,
  text: null,
  review: null,
  otherOpenVersion: null,
  submittedForReview: false,
  released: true,
};
const existing: ReleaseStateView = {
  version: {
    id: 'v2',
    state: 'PREPARE_FOR_SUBMISSION',
    editable: true,
    buildId: null,
    releaseType: 'AFTER_APPROVAL',
    copyright: null,
    phased: false,
  },
  text: { whatsNew: 'Old', description: 'Desc' },
  review: null,
  otherOpenVersion: null,
  submittedForReview: false,
  released: true,
};
const inReview: ReleaseStateView = {
  ...existing,
  version: {
    id: 'v2',
    state: 'IN_REVIEW',
    editable: false,
    buildId: null,
    releaseType: null,
    copyright: null,
    phased: false,
  },
};
const readiness = (missing: { id: string; fix: 'agent' | 'user' }[]): Readiness => ({
  version: { id: 'v2', versionString: '1.1', state: 'PREPARE_FOR_SUBMISSION', editable: true },
  checks: missing.map((m) => ({
    id: m.id,
    label: m.id,
    status: 'missing',
    detail: 'needed',
    fix: m.fix,
  })),
  ready: missing.length === 0,
});
const plan = (
  release: ReleaseInput,
  state = existing,
  r: Readiness | null = readiness([]),
  b: Build | null = build,
) =>
  buildReleasePlan({
    appId: APP,
    appName: 'EatWise',
    release: ReleaseSchema.parse(release),
    state,
    build: b,
    readiness: r,
  });

describe('release plan', () => {
  it('goes from a new version to submission in Apple’s order', () => {
    const p = plan(
      {
        versionString: '1.1',
        buildId: 'b1',
        usesNonExemptEncryption: false,
        text: { whatsNew: 'Faster logging' },
        reviewContact: {
          firstName: 'Ada',
          lastName: 'L',
          phone: '+1 555 0100',
          email: 'ada@x.dev',
        },
        copyright: '2026 Ada',
        submit: true,
      },
      absent,
      null,
    );
    expect(p.kind).toBe('release');
    expect(p.steps.map((s) => s.kind)).toEqual([
      RELEASE_STEP.version,
      RELEASE_STEP.options,
      BUILD_STEP.compliance,
      RELEASE_STEP.attach,
      RELEASE_STEP.text,
      RELEASE_STEP.review,
      RELEASE_STEP.submit,
    ]);
    const submit = p.steps.at(-1);
    expect(submit?.destructive).toBe(true);
    // The text step can't know the inherited text, so it isn't stale-checked.
    expect(p.steps[4]?.input).toMatchObject({ before: null, after: 'Faster logging' });
  });

  it('skips what is already in place', () => {
    const p = plan({
      versionString: '1.1',
      text: { whatsNew: 'Old', description: 'A new, longer description' },
    });
    expect(p.steps.map((s) => [s.kind, s.change])).toEqual([
      [RELEASE_STEP.version, 'unchanged'],
      [RELEASE_STEP.text, 'unchanged'],
      [RELEASE_STEP.text, 'update'],
    ]);
  });

  it('refuses to submit while the user still has to fix something', () => {
    expect(() =>
      plan(
        { versionString: '1.1', submit: true },
        existing,
        readiness([{ id: 'screenshots', fix: 'user' }]),
      ),
    ).toThrow(/Still missing: screenshots/);
  });

  it('counts the plan’s own steps as covering readiness gaps', () => {
    const p = plan(
      {
        versionString: '1.1',
        buildId: 'b1',
        usesNonExemptEncryption: false,
        text: { whatsNew: 'x' },
        submit: true,
      },
      existing,
      readiness([
        { id: 'build', fix: 'agent' },
        { id: 'compliance', fix: 'agent' },
        { id: 'whatsNew', fix: 'agent' },
      ]),
    );
    expect(p.steps.at(-1)?.kind).toBe(RELEASE_STEP.submit);
  });

  it('refuses What’s New on an app’s first version', () => {
    expect(() =>
      plan({ versionString: '1.1', text: { whatsNew: 'Hi' } }, { ...existing, released: false }),
    ).toThrow(/first version/);
    const p = plan(
      { versionString: '1.1', text: { description: 'A proper description' } },
      { ...existing, released: false },
    );
    expect(p.steps.some((s) => s.kind === RELEASE_STEP.text)).toBe(true);
  });

  it('asks for the App Review contact before saving notes alone', () => {
    expect(() =>
      plan({ versionString: '1.1', reviewNotes: 'Sign in with the demo account' }),
    ).toThrow(/App Review contact/);
    const ok = plan({
      versionString: '1.1',
      reviewNotes: 'Sign in with the demo account',
      reviewContact: { firstName: 'Ada', lastName: 'L', phone: '+1 555 0100', email: 'ada@x.dev' },
    });
    expect(ok.steps.some((s) => s.kind === RELEASE_STEP.review)).toBe(true);
  });

  it('enforces Apple’s rules before drafting', () => {
    expect(() =>
      plan({ versionString: '1.2', buildId: 'b1', usesNonExemptEncryption: false }),
    ).toThrow(/for version 1.1/);
    expect(() => plan({ versionString: '1.1', buildId: 'b1' })).toThrow(/export compliance/);
    expect(() =>
      plan({ versionString: '1.1', buildId: 'b1' }, existing, null, {
        ...build,
        processingState: 'PROCESSING',
      }),
    ).toThrow(/processing/);
    expect(() => plan({ versionString: '2.0' }, { ...absent, otherOpenVersion: '1.1' })).toThrow(
      /one at a time/,
    );
    expect(() => plan({ versionString: '1.1' }, inReview)).toThrow(/in review/);
    expect(() => plan({ versionString: '1.1', submit: true }, absent, null, null)).toThrow(
      /a build/,
    );
  });
});
