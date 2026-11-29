import type { BetaGroup, Build, BuildActions, NextVersion, Plan } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';

export const BUILD_STEP = {
  compliance: 'asc.build.compliance',
  whatToTest: 'asc.build.whatToTest',
  group: 'asc.build.group',
  betaReview: 'asc.build.betaReview',
  attach: 'asc.build.attach',
} as const;

const short = (s: string | null, n = 80) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > n ? `“${t.slice(0, n - 1)}…”` : `“${t}”`) : 'empty';
};

/**
 * Actions on one build, as a plan diffed against App Store Connect now.
 * Order matters: compliance unlocks testing, testing info before review,
 * attaching to the store version last.
 */
export function buildBuildPlan(input: {
  appId: string;
  appName: string;
  build: Build;
  groups: BetaGroup[];
  nextVersion: NextVersion;
  actions: BuildActions;
  goal?: string;
}): Plan {
  const { build: b, actions: a, nextVersion: next } = input;
  const label = `${b.version ?? '?'} (${b.buildNumber})`;
  if (b.expired) throw appError('INVALID_INPUT', `Build ${label} has expired.`);
  if (b.processingState !== 'VALID')
    throw appError(
      'INVALID_INPUT',
      `Build ${label} is still ${b.processingState.toLowerCase()}. Wait until Apple finishes processing it.`,
    );

  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'build',
    title: `Build ${label} of ${input.appName}`,
    goal: input.goal ?? 'Get a build to testers or attach it to the next release',
  });
  const group = `Build ${label}`;

  if (a.usesNonExemptEncryption !== undefined) {
    if (
      b.usesNonExemptEncryption !== null &&
      b.usesNonExemptEncryption !== a.usesNonExemptEncryption
    ) {
      throw appError(
        'INVALID_INPUT',
        'Export compliance was already answered differently for this build.',
      );
    }
    plan.add({
      kind: BUILD_STEP.compliance,
      input: { buildId: b.id, usesNonExemptEncryption: a.usesNonExemptEncryption },
      change: b.usesNonExemptEncryption === null ? 'create' : 'unchanged',
      group,
      title:
        b.usesNonExemptEncryption === null
          ? 'Answer export compliance'
          : 'Export compliance is already answered',
      detail: a.usesNonExemptEncryption
        ? 'Uses non-exempt encryption: yes. Apple may ask for documentation.'
        : 'Uses non-exempt encryption: no (standard HTTPS and Apple’s own encryption only).',
    });
  }

  if (a.whatToTest !== undefined) {
    const same = (b.whatToTest ?? '') === a.whatToTest;
    plan.add({
      kind: BUILD_STEP.whatToTest,
      input: { buildId: b.id, locale: 'en-US', before: b.whatToTest, after: a.whatToTest },
      change: same ? 'unchanged' : 'update',
      group,
      title: same ? '“What to Test” is already this' : 'Set “What to Test”',
      detail: same ? 'Nothing to change.' : `${short(b.whatToTest)} → ${short(a.whatToTest)}`,
    });
  }

  for (const gid of a.addToGroups ?? []) {
    const g = input.groups.find((x) => x.id === gid);
    if (!g) throw appError('NOT_FOUND', `No TestFlight group with id ${gid}.`);
    const has = b.betaGroupIds.includes(gid) || g.hasAccessToAllBuilds;
    plan.add({
      kind: BUILD_STEP.group,
      input: { groupId: gid, buildId: b.id },
      change: has ? 'unchanged' : 'create',
      group,
      title: has ? `“${g.name}” already has this build` : `Give “${g.name}” this build`,
      detail: `${g.internal ? 'Internal' : 'External'} group${g.testers !== null ? ` · ${g.testers} tester${g.testers === 1 ? '' : 's'}` : ''}${!g.internal && !has ? ' · external testers get it after beta review' : ''}`,
    });
  }

  if (a.submitForBetaReview) {
    const answered = b.usesNonExemptEncryption !== null || a.usesNonExemptEncryption !== undefined;
    if (!answered)
      throw appError(
        'INVALID_INPUT',
        'Answer export compliance before submitting for beta review.',
      );
    plan.add({
      kind: BUILD_STEP.betaReview,
      input: { buildId: b.id },
      change: b.betaReviewState ? 'unchanged' : 'create',
      group,
      title: b.betaReviewState
        ? `Already submitted for beta review (${b.betaReviewState.replaceAll('_', ' ').toLowerCase()})`
        : 'Submit for TestFlight beta review',
      detail:
        'Apple reviews the first build of each version before external testers can install it.',
    });
  }

  if (a.attachToNextVersion) {
    if (!next)
      throw appError(
        'INVALID_INPUT',
        'There is no App Store version being prepared. Create one in App Store Connect first.',
      );
    if (!next.editable)
      throw appError(
        'INVALID_INPUT',
        `Version ${next.versionString} is ${next.state.replaceAll('_', ' ').toLowerCase()}, so its build can’t change now.`,
      );
    if (b.version && b.version !== next.versionString) {
      throw appError(
        'INVALID_INPUT',
        `Build ${label} is for version ${b.version}, not ${next.versionString}.`,
      );
    }
    const same = next.buildId === b.id;
    plan.add({
      kind: BUILD_STEP.attach,
      input: { versionId: next.id, buildId: b.id, expectedCurrentBuildId: next.buildId },
      change: same ? 'unchanged' : next.buildId ? 'update' : 'create',
      group: `App Store version ${next.versionString}`,
      title: same
        ? `Already attached to ${next.versionString}`
        : `Attach to version ${next.versionString}`,
      detail:
        next.buildId && !same
          ? 'Replaces the build attached now.'
          : 'This is the build Apple reviews and ships with the version.',
    });
  }
  return plan.finalize();
}
