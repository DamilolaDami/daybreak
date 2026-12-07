// Mock mode for shipping a release as one plan and opening a pull request
// for a Daybreak fix branch (ADR 0026). Step text matches what the plan
// builders write.
import type { Output } from '@daybreak/contracts';
import { PACE, TIDEPOOL } from './apps';
import { HOUR, ago, uid } from './time';

type Plan = Output<'plans.get'>;
type Step = Plan['steps'][number];

const step = (group: number, n: number, s: Partial<Step> & Pick<Step, 'kind' | 'title'>): Step => ({
  id: uid(group, n),
  ordinal: n,
  input: {},
  destructive: false,
  status: 'pending',
  detail: '',
  change: 'create',
  group: '',
  ...s,
});

export const shipPlan: Plan = {
  id: uid(3, 5),
  appId: PACE,
  kind: 'ship',
  title: 'Ship Pace Notes 1.8.0 to App Review',
  goal: 'Get 1.8.0 built, uploaded and submitted for App Review',
  status: 'draft',
  steps: [
    step(8, 0, {
      kind: 'asc.release.version',
      title: 'Create version 1.8.0',
      detail: 'Apple copies the current listing and screenshots into it.',
      change: 'create',
      group: 'Version 1.8.0',
    }),
    step(8, 1, {
      kind: 'build.upload',
      title: 'Build main @ 4e1c9a2 and upload to App Store Connect',
      detail: 'flutter build ipa --release · “Split times for interval runs”',
      group: 'Build',
    }),
    step(8, 2, {
      kind: 'asc.ship.attach',
      title: 'Wait for Apple to process the build, then attach it to 1.8.0',
      detail:
        'Usually 5–30 minutes; waits up to an hour. Encryption: standard only, nothing to declare.',
      group: 'Build',
    }),
    step(8, 3, {
      kind: 'asc.release.text',
      title: 'Set What’s New',
      detail: '“Split times for interval runs, and a calmer lock-screen widget.”',
      change: 'create',
      group: 'Listing (en-US)',
    }),
    step(8, 4, {
      kind: 'asc.release.submit',
      title: 'Submit 1.8.0 for App Review',
      detail: 'Apple reviews it, usually within a day. You choose when it goes live.',
      change: 'create',
      destructive: true,
      group: 'Submit',
    }),
  ],
  confirmedDestructive: [],
  createdAt: ago(0.1 * HOUR),
  approvedAt: null,
};

export const pullRequestPlan: Plan = {
  id: uid(3, 6),
  appId: TIDEPOOL,
  kind: 'github_pr',
  title: 'Open a pull request: “Recreate the CloudKit zone when it’s missing”',
  goal: 'Get the 4.2 sync crash fix reviewed in northlight/tidepool',
  status: 'draft',
  steps: [
    step(9, 0, {
      kind: 'github.pr.open',
      title: 'Push the branch and open the pull request',
      detail:
        'daybreak/fix-ckrecord-zone-not-found-7b3e0d1 → main in northlight/tidepool · 1 commit · at 9c41f2e · pushed with your own git, never forced',
      change: 'create',
      group: 'northlight/tidepool',
    }),
  ],
  confirmedDestructive: [],
  createdAt: ago(0.2 * HOUR),
  approvedAt: null,
};

/**
 * What approving looks like in mock mode: the ship plan stops mid-way,
 * waiting for Apple; anything else finishes, with the pull request link.
 */
export function demoApplied(p: Plan, now: number): Plan {
  const shipping = p.id === shipPlan.id;
  const steps = p.steps.map((st, i): Step => {
    if (st.status === 'skipped' || st.change === 'unchanged') return st;
    if (!shipping) {
      return {
        ...st,
        status: 'done',
        ...(st.kind === 'github.pr.open'
          ? { result: { created: true, url: 'https://github.com/northlight/tidepool/pull/214' } }
          : {}),
      };
    }
    if (i < 2)
      return { ...st, status: 'done', ...(i === 1 ? { result: { buildNumber: '87' } } : {}) };
    return { ...st, status: i === 2 ? 'running' : 'pending' };
  });
  return { ...p, steps, status: shipping ? 'running' : 'succeeded', approvedAt: now };
}
