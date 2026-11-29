import { describe, expect, it } from 'vitest';
import type { BetaGroup, Build } from '@daybreak/contracts';
import { BUILD_STEP, buildBuildPlan } from './build-plan';

const APP = '00000000-0000-4000-8000-000000000001';
const build: Build = {
  id: 'b1',
  buildNumber: '118',
  version: '2.0.0',
  uploadedAt: 1,
  expiresAt: null,
  expired: false,
  processingState: 'VALID',
  usesNonExemptEncryption: null,
  iconUrl: null,
  internalState: 'MISSING_EXPORT_COMPLIANCE',
  externalState: null,
  betaReviewState: null,
  betaGroupIds: [],
  appStoreVersionId: null,
  whatToTest: null,
};
const groups: BetaGroup[] = [
  {
    id: 'g1',
    name: 'Team',
    internal: true,
    hasAccessToAllBuilds: false,
    publicLink: null,
    testers: 3,
  },
  {
    id: 'g2',
    name: 'Public',
    internal: false,
    hasAccessToAllBuilds: false,
    publicLink: null,
    testers: 120,
  },
];
const next = {
  id: 'v2',
  versionString: '2.0.0',
  state: 'PREPARE_FOR_SUBMISSION',
  editable: true,
  buildId: null,
};

describe('buildBuildPlan', () => {
  it('orders compliance, notes, groups, review, then attach', () => {
    const plan = buildBuildPlan({
      appId: APP,
      appName: 'EatWise',
      build,
      groups,
      nextVersion: next,
      actions: {
        buildId: 'b1',
        usesNonExemptEncryption: false,
        whatToTest: 'Try the scanner',
        addToGroups: ['g1', 'g2'],
        submitForBetaReview: true,
        attachToNextVersion: true,
      },
    });
    expect(plan.title).toBe('Build 2.0.0 (118) of EatWise');
    expect(plan.steps.map((s) => s.kind)).toEqual([
      BUILD_STEP.compliance,
      BUILD_STEP.whatToTest,
      BUILD_STEP.group,
      BUILD_STEP.group,
      BUILD_STEP.betaReview,
      BUILD_STEP.attach,
    ]);
    expect(plan.steps.every((s) => s.change !== 'unchanged' && !s.destructive)).toBe(true);
    expect(plan.steps[3]?.detail).toContain('after beta review');
  });

  it('marks what is already done and enforces Apple’s rules', () => {
    const done = {
      ...build,
      usesNonExemptEncryption: false,
      betaGroupIds: ['g1'],
      betaReviewState: 'APPROVED',
    };
    const plan = buildBuildPlan({
      appId: APP,
      appName: 'EatWise',
      build: done,
      groups,
      nextVersion: { ...next, buildId: 'b1' },
      actions: {
        buildId: 'b1',
        usesNonExemptEncryption: false,
        addToGroups: ['g1'],
        submitForBetaReview: true,
        attachToNextVersion: true,
      },
    });
    expect(plan.steps.every((s) => s.change === 'unchanged')).toBe(true);

    expect(() =>
      buildBuildPlan({
        appId: APP,
        appName: 'E',
        build,
        groups,
        nextVersion: next,
        actions: { buildId: 'b1', submitForBetaReview: true },
      }),
    ).toThrow(/export compliance/);
    expect(() =>
      buildBuildPlan({
        appId: APP,
        appName: 'E',
        build: { ...build, processingState: 'PROCESSING' },
        groups,
        nextVersion: next,
        actions: { buildId: 'b1', attachToNextVersion: true },
      }),
    ).toThrow(/still processing/);
    expect(() =>
      buildBuildPlan({
        appId: APP,
        appName: 'E',
        build: { ...build, version: '1.9.9' },
        groups,
        nextVersion: next,
        actions: { buildId: 'b1', attachToNextVersion: true },
      }),
    ).toThrow(/for version 1.9.9, not 2.0.0/);
    expect(() =>
      buildBuildPlan({
        appId: APP,
        appName: 'E',
        build,
        groups,
        nextVersion: { ...next, editable: false, state: 'IN_REVIEW' },
        actions: { buildId: 'b1', attachToNextVersion: true },
      }),
    ).toThrow(/in review/);
  });
});
