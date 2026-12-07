import type { Build, Plan, Readiness, Release } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { BUILD_STEP } from './build-plan';
import { PlanBuilder } from './plan-builder';

export const RELEASE_STEP = {
  version: 'asc.release.version',
  options: 'asc.release.options',
  attach: 'asc.release.attach',
  text: 'asc.release.text',
  review: 'asc.release.review',
  submit: 'asc.release.submit',
} as const;

/** What App Store Connect has now for this version (mirrors the connector's ReleaseState). */
export interface ReleaseStateView {
  version: {
    id: string;
    state: string;
    editable: boolean;
    buildId: string | null;
    releaseType: string | null;
    copyright: string | null;
    phased: boolean;
  } | null;
  text: Partial<Record<string, string | null>> | null;
  review: Partial<Record<string, string | boolean | null>> | null;
  otherOpenVersion: string | null;
  submittedForReview: boolean;
  /** Whether any version was ever on the App Store. */
  released: boolean;
}

const TEXT_LABEL: Record<string, string> = {
  whatsNew: 'What’s New',
  description: 'Description',
  keywords: 'Keywords',
  promotionalText: 'Promotional text',
  supportUrl: 'Support URL',
  marketingUrl: 'Marketing URL',
};

const short = (s: string | null | undefined, n = 80) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > n ? `“${t.slice(0, n - 1)}…”` : `“${t}”`) : 'empty';
};

/**
 * One plan from "new version" to "Submitted for Review". Steps run in Apple's
 * order: version, options, compliance, build, text, App Review info, submit.
 * Submitting is marked destructive so the user ticks it explicitly.
 */
export function buildReleasePlan(input: {
  appId: string;
  appName: string;
  release: Release;
  state: ReleaseStateView;
  /** The build to attach, looked up by the caller. */
  build: Build | null;
  /** Readiness of this version now (null when it doesn't exist yet). */
  readiness: Readiness | null;
  goal?: string;
}): Plan {
  const { release: r, state: s } = input;
  const vs = r.versionString;
  const v = s.version;

  if (s.otherOpenVersion && !v) {
    throw appError(
      'INVALID_INPUT',
      `Version ${s.otherOpenVersion} is already being prepared. Apple allows one at a time: use ${s.otherOpenVersion}, or remove it in App Store Connect first.`,
    );
  }
  if (v && !v.editable) {
    throw appError(
      'INVALID_INPUT',
      `Version ${vs} is ${v.state.replaceAll('_', ' ').toLowerCase()} and can’t be changed now.`,
    );
  }

  if (!s.released && r.text?.whatsNew !== undefined) {
    throw appError(
      'INVALID_INPUT',
      'Apple doesn’t allow What’s New on an app’s first version. Leave text.whatsNew out and put the highlights in the description or promotional text.',
    );
  }

  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'release',
    title: `${r.submit ? 'Submit' : 'Prepare'} ${input.appName} ${vs}`,
    goal: input.goal ?? (r.submit ? `Get ${vs} submitted for App Review` : `Prepare version ${vs}`),
  });
  const group = `Version ${vs}`;

  plan.add({
    kind: RELEASE_STEP.version,
    input: {
      versionString: vs,
      ...(r.releaseType ? { releaseType: r.releaseType } : {}),
      ...(r.copyright ? { copyright: r.copyright } : {}),
    },
    change: v ? 'unchanged' : 'create',
    group,
    title: v ? `Version ${vs} exists` : `Create version ${vs}`,
    detail: v
      ? 'Nothing to create.'
      : 'Apple copies the current listing and screenshots into the new version.',
  });

  const optChanges: string[] = [];
  if (r.releaseType && r.releaseType !== v?.releaseType)
    optChanges.push(
      r.releaseType === 'MANUAL'
        ? 'release manually after approval'
        : 'release as soon as Apple approves',
    );
  if (r.copyright && r.copyright !== v?.copyright) optChanges.push(`copyright “${r.copyright}”`);
  if (r.phasedRelease && !v?.phased) optChanges.push('phased release over 7 days');
  if (r.releaseType || r.copyright || r.phasedRelease) {
    plan.add({
      kind: RELEASE_STEP.options,
      input: {
        versionString: vs,
        releaseType: r.releaseType,
        copyright: r.copyright,
        phased: r.phasedRelease ?? false,
      },
      change: optChanges.length ? (v ? 'update' : 'create') : 'unchanged',
      group,
      title: optChanges.length ? 'Set release options' : 'Release options are already set',
      detail: optChanges.length ? optChanges.join(' · ') : 'Nothing to change.',
    });
  }

  if (r.buildId) {
    const b = input.build;
    if (!b)
      throw appError('NOT_FOUND', 'That build isn’t among the recent builds. Call get_builds.');
    const label = `${b.version ?? '?'} (${b.buildNumber})`;
    if (b.processingState !== 'VALID')
      throw appError(
        'INVALID_INPUT',
        `Build ${label} is ${b.processingState.toLowerCase()}. Wait until Apple finishes processing it.`,
      );
    if (b.version && b.version !== vs)
      throw appError(
        'INVALID_INPUT',
        `Build ${label} is for version ${b.version}, not ${vs}. Upload a ${vs} build or use version ${b.version}.`,
      );
    if (b.usesNonExemptEncryption === null && r.usesNonExemptEncryption === undefined)
      throw appError(
        'INVALID_INPUT',
        `Build ${label} has no export compliance answer. Set usesNonExemptEncryption (most apps: false).`,
      );
    if (b.usesNonExemptEncryption === null && r.usesNonExemptEncryption !== undefined) {
      plan.add({
        kind: BUILD_STEP.compliance,
        input: { buildId: b.id, usesNonExemptEncryption: r.usesNonExemptEncryption },
        change: 'create',
        group: `Build ${label}`,
        title: 'Answer export compliance',
        detail: r.usesNonExemptEncryption
          ? 'Uses non-exempt encryption: yes. Apple may ask for documentation.'
          : 'Uses non-exempt encryption: no (standard HTTPS and Apple’s own encryption only).',
      });
    }
    const same = v?.buildId === b.id;
    plan.add({
      kind: RELEASE_STEP.attach,
      input: { versionString: vs, buildId: b.id, expectedCurrentBuildId: v?.buildId ?? null },
      change: same ? 'unchanged' : v?.buildId ? 'update' : 'create',
      group,
      title: same ? `Build ${label} is attached` : `Attach build ${label}`,
      detail:
        v?.buildId && !same
          ? 'Replaces the build attached now.'
          : 'This is the build Apple reviews and ships.',
    });
  }

  for (const [field, after] of Object.entries(r.text ?? {})) {
    if (after === undefined) continue;
    // A version that doesn't exist yet will start with the previous text, so
    // "before" is unknown and the executor won't stale-check it.
    const before = v ? (s.text?.[field] ?? '') : null;
    const same = before !== null && before === after;
    plan.add({
      kind: RELEASE_STEP.text,
      input: { versionString: vs, locale: r.locale, field, before, after },
      change: same ? 'unchanged' : before ? 'update' : 'create',
      group: `Listing (${r.locale})`,
      title: same
        ? `${TEXT_LABEL[field]} is already this`
        : `Set ${TEXT_LABEL[field]?.toLowerCase()}`,
      detail: same
        ? 'Nothing to change.'
        : before === null
          ? short(after, 120)
          : `${short(before)} → ${short(after)}`,
    });
  }

  const wanted: Record<string, string | boolean> = {};
  if (r.reviewContact) {
    wanted.contactFirstName = r.reviewContact.firstName;
    wanted.contactLastName = r.reviewContact.lastName;
    wanted.contactPhone = r.reviewContact.phone;
    wanted.contactEmail = r.reviewContact.email;
  }
  if (r.reviewNotes !== undefined) wanted.notes = r.reviewNotes;
  if (r.demoAccountRequired !== undefined) wanted.demoAccountRequired = r.demoAccountRequired;
  if (r.demoAccountName !== undefined) wanted.demoAccountName = r.demoAccountName;
  // Apple only creates App Review information together with a full contact.
  const hasContact = ['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail'].every(
    (k) => wanted[k] ?? s.review?.[k],
  );
  if (Object.keys(wanted).length && !hasContact) {
    throw appError(
      'INVALID_INPUT',
      'Apple needs the App Review contact (first and last name, phone, email) before notes or a demo account can be saved. Ask the user for reviewContact.',
    );
  }
  if (Object.keys(wanted).length) {
    const diff = Object.keys(wanted).filter((k) => s.review?.[k] !== wanted[k]);
    plan.add({
      kind: RELEASE_STEP.review,
      input: { versionString: vs, details: wanted },
      change: diff.length === 0 ? 'unchanged' : s.review ? 'update' : 'create',
      group: 'App Review information',
      title: diff.length ? 'Set App Review information' : 'App Review information is already set',
      detail: diff.length
        ? [
            r.reviewContact &&
              `Contact: ${r.reviewContact.firstName} ${r.reviewContact.lastName}, ${r.reviewContact.email}`,
            r.reviewNotes !== undefined && `Notes: ${short(r.reviewNotes, 100)}`,
            r.demoAccountRequired !== undefined &&
              `Demo account ${r.demoAccountRequired ? 'required' : 'not required'}`,
          ]
            .filter(Boolean)
            .join(' · ')
        : 'Nothing to change.',
    });
  }

  if (r.submit) {
    const blockers = stillMissing(input.readiness, r, !!v, s.released);
    if (blockers.length) {
      throw appError(
        'INVALID_INPUT',
        `Can’t submit yet. Still missing: ${blockers.join('; ')}. Leave submit off to prepare the rest now.`,
      );
    }
    plan.add({
      kind: RELEASE_STEP.submit,
      input: { versionString: vs },
      change: s.submittedForReview ? 'unchanged' : 'create',
      destructive: !s.submittedForReview,
      group: 'App Review',
      title: s.submittedForReview ? 'Already submitted for review' : `Submit ${vs} for App Review`,
      detail:
        'Apple usually reviews within a day. You can withdraw it in App Store Connect until review starts.',
    });
  }
  return plan.finalize();
}

/** Readiness items still missing once this plan's steps have run. */
export function stillMissing(
  readiness: Readiness | null,
  r: Release,
  exists: boolean,
  released: boolean,
): string[] {
  const covered = new Set<string>();
  if (r.buildId) covered.add('build').add('compliance');
  if (r.usesNonExemptEncryption !== undefined) covered.add('compliance');
  for (const [k, val] of Object.entries(r.text ?? {})) if (val) covered.add(k);
  if (r.reviewContact) covered.add('reviewContact');
  if (r.copyright) covered.add('copyright');
  covered.add('version');
  const missing = (readiness?.checks ?? [])
    .filter((c) => c.status === 'missing' && !covered.has(c.id))
    .map((c) => `${c.label} (${c.detail})`);
  // A brand-new version inherits text and screenshots, but has no build yet.
  if (!exists && !r.buildId) missing.push('a build (attach one with buildId)');
  if (!exists && released && !r.text?.whatsNew) missing.push('What’s New (text.whatsNew)');
  return missing;
}
