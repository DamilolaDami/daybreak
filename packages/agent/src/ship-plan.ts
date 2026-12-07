import {
  BUILD_UPLOAD_STEP,
  BuildUploadStepSchema,
  SHIP_STEP,
  ShipAttachStepSchema,
  ShipPromoteStepSchema,
  type BuildStore,
  type Plan,
  type Readiness,
  type ReleaseBuild,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';
import { RELEASE_STEP, stillMissing, type ReleaseStateView } from './release-plan';

export interface ShipCommit {
  sha: string;
  branch: string | null;
  subject: string;
}

export interface AppStoreShip {
  versionString: string;
  locale: string;
  whatsNew?: string;
  usesNonExemptEncryption: boolean;
  submit: boolean;
  state: ReleaseStateView;
  readiness: Readiness | null;
}

export interface GooglePlayShip {
  /** 1–100: the share of production users who get it first. */
  rolloutPercent: number;
  notes?: string;
}

/**
 * Ship a release as one plan (ADR 0026). App Store: version, build and
 * upload, wait for processing and attach, What's New, submit. Google Play:
 * build and upload to internal testing, then release to a share of
 * production. Submitting and releasing to production are destructive, so the
 * user confirms them a second time.
 */
export function buildShipPlan(input: {
  appId: string;
  appName: string;
  store: BuildStore;
  build: ReleaseBuild;
  commit: ShipCommit;
  appStore?: AppStoreShip;
  googlePlay?: GooglePlayShip;
  goal?: string;
}): Plan {
  const { commit, build } = input;
  const at = `${commit.branch ? `${commit.branch} @ ` : ''}${commit.sha.slice(0, 7)}`;
  const how = `${build.argv.join(' ')}${build.cwd ? ` in ${build.cwd}` : ''} · “${commit.subject.slice(0, 80)}”`;

  if (input.store === 'app_store') {
    const a = input.appStore;
    if (!a) throw appError('INVALID_INPUT', 'An App Store release needs a version string.');
    return appStorePlan(input, a, at, how);
  }
  const g = input.googlePlay;
  if (!g) throw appError('INVALID_INPUT', 'A Google Play release needs a rollout share.');
  if (!(g.rolloutPercent >= 1 && g.rolloutPercent <= 100))
    throw appError('INVALID_INPUT', 'The rollout share must be between 1 and 100 percent.');

  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'ship',
    title: `Ship ${input.appName} to Google Play (${g.rolloutPercent}% of users)`,
    goal: input.goal ?? `Release the latest commit to ${g.rolloutPercent}% of Google Play users`,
  });
  const { stepId } = plan.add({
    kind: BUILD_UPLOAD_STEP,
    input: BuildUploadStepSchema.parse({
      store: 'google_play',
      commit: commit.sha,
      build,
      ...(g.notes ? { notes: g.notes } : {}),
    }),
    title: `Build ${at} and upload to internal testing`,
    detail: how,
    group: 'Build',
  });
  plan.add({
    kind: SHIP_STEP.promote,
    input: ShipPromoteStepSchema.parse({
      uploadStepId: stepId,
      userFraction: g.rolloutPercent / 100,
      ...(g.notes ? { notes: g.notes } : {}),
    }),
    destructive: true,
    title:
      g.rolloutPercent === 100
        ? 'Release to everyone on Google Play'
        : `Release to ${g.rolloutPercent}% of Google Play users`,
    detail:
      g.rolloutPercent === 100
        ? 'Everyone gets the update. You can still halt it from the app’s rollout controls.'
        : 'A staged rollout. Widen, halt or complete it later from the app’s rollout controls.',
    group: 'Production',
  });
  return plan.finalize();
}

function appStorePlan(
  input: { appId: string; appName: string; build: ReleaseBuild; commit: ShipCommit; goal?: string },
  a: AppStoreShip,
  at: string,
  how: string,
): Plan {
  const vs = a.versionString;
  const v = a.state.version;
  if (a.state.otherOpenVersion && !v)
    throw appError(
      'INVALID_INPUT',
      `Version ${a.state.otherOpenVersion} is already being prepared. Apple allows one at a time: ship ${a.state.otherOpenVersion}, or remove it in App Store Connect first.`,
    );
  if (v && !v.editable)
    throw appError(
      'INVALID_INPUT',
      `Version ${vs} is ${v.state.replaceAll('_', ' ').toLowerCase()} and can’t be changed now.`,
    );
  if (!a.state.released && a.whatsNew !== undefined)
    throw appError(
      'INVALID_INPUT',
      'Apple doesn’t allow What’s New on an app’s first version. Leave whatsNew out.',
    );
  if (a.submit) {
    const blockers = stillMissing(
      a.readiness,
      {
        versionString: vs,
        locale: a.locale,
        buildId: 'from-upload',
        usesNonExemptEncryption: a.usesNonExemptEncryption,
        ...(a.whatsNew ? { text: { whatsNew: a.whatsNew } } : {}),
        submit: true,
      },
      !!v,
      a.state.released,
    );
    if (blockers.length)
      throw appError(
        'INVALID_INPUT',
        `Can’t submit yet. Still missing: ${blockers.join('; ')}. Set submit to false to build, upload and attach now.`,
      );
  }

  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'ship',
    title: `Ship ${input.appName} ${vs}${a.submit ? ' to App Review' : ''}`,
    goal:
      input.goal ??
      (a.submit
        ? `Get ${vs} built, uploaded and submitted for App Review`
        : `Get ${vs} built and attached`),
  });
  const group = `Version ${vs}`;
  plan.add({
    kind: RELEASE_STEP.version,
    input: { versionString: vs },
    change: v ? 'unchanged' : 'create',
    group,
    title: v ? `Version ${vs} exists` : `Create version ${vs}`,
    detail: v ? 'Nothing to create.' : 'Apple copies the current listing and screenshots into it.',
  });
  const { stepId } = plan.add({
    kind: BUILD_UPLOAD_STEP,
    input: BuildUploadStepSchema.parse({
      store: 'app_store',
      commit: input.commit.sha,
      build: input.build,
    }),
    title: `Build ${at} and upload to App Store Connect`,
    detail: how,
    group: 'Build',
  });
  plan.add({
    kind: SHIP_STEP.attach,
    input: ShipAttachStepSchema.parse({
      versionString: vs,
      uploadStepId: stepId,
      usesNonExemptEncryption: a.usesNonExemptEncryption,
      expectedCurrentBuildId: v?.buildId ?? null,
    }),
    title: `Wait for Apple to process the build, then attach it to ${vs}`,
    detail: `Usually 5–30 minutes; waits up to an hour. Encryption: ${a.usesNonExemptEncryption ? 'its own, so Apple needs export documents' : 'standard only, nothing to declare'}.`,
    group: 'Build',
  });
  if (a.whatsNew !== undefined) {
    const before = v ? (a.state.text?.whatsNew ?? '') : null;
    const same = before !== null && before === a.whatsNew;
    plan.add({
      kind: RELEASE_STEP.text,
      input: { versionString: vs, locale: a.locale, field: 'whatsNew', before, after: a.whatsNew },
      change: same ? 'unchanged' : before ? 'update' : 'create',
      group: `Listing (${a.locale})`,
      title: same ? 'What’s New is already this' : 'Set What’s New',
      detail: same ? 'Nothing to change.' : `“${a.whatsNew.replace(/\s+/g, ' ').slice(0, 140)}”`,
    });
  }
  if (a.submit)
    plan.add({
      kind: RELEASE_STEP.submit,
      input: { versionString: vs },
      change: a.state.submittedForReview ? 'unchanged' : 'create',
      destructive: !a.state.submittedForReview,
      group: 'App Review',
      title: a.state.submittedForReview
        ? 'Already submitted for review'
        : `Submit ${vs} for App Review`,
      detail:
        'Apple usually reviews within a day. You can withdraw it in App Store Connect until review starts.',
    });
  return plan.finalize();
}
