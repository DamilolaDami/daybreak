import type { Plan } from '@daybreak/contracts';

/** Wording that depends on what a plan does, so a reply plan never talks about subscriptions. */
export interface PlanCopy {
  /** Where the changes go. */
  target: string;
  /** Button and dialog verb for n included steps. */
  action: (n: number) => string;
  /** What happens next, shown in the approve dialog. */
  note: string;
  done: { title: string; body: string };
}

const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const COPY: Record<string, PlanCopy> = {
  release: {
    target: 'App Store Connect',
    action: (n) => `Apply ${s(n, 'step')}`,
    note: 'Text, build and App Review details can be changed again while the version is being prepared. A submission can be withdrawn in App Store Connect until review starts.',
    done: {
      title: 'Applied in App Store Connect',
      body: 'If the plan submitted the version, it now waits for App Review, which usually takes about a day.',
    },
  },
  listing: {
    target: 'App Store Connect',
    action: (n) => `Apply ${s(n, 'change')}`,
    note: 'Promotional text updates right away. Everything else appears on the App Store when the version is released.',
    done: { title: 'Applied in App Store Connect', body: 'The listing now matches the plan.' },
  },
  build: {
    target: 'App Store Connect',
    action: (n) => `Apply ${s(n, 'change')}`,
    note: 'Internal testers get the build right away. External testers get it after Apple’s beta review.',
    done: { title: 'Applied in App Store Connect', body: 'TestFlight now has these changes.' },
  },
  replies: {
    target: 'the stores',
    action: (n) => `Post ${s(n, 'reply', 'replies')}`,
    note: 'Replies are public and appear under each review within a few minutes. Daybreak never overwrites an existing reply.',
    done: {
      title: 'Replies posted',
      body: 'They show under each review once the store refreshes.',
    },
  },
  'price-change': {
    target: 'the stores',
    action: (n) => `Apply ${s(n, 'price change')}`,
    note: 'New prices apply to new subscribers only. Everyone already subscribed keeps what they pay. Each change asks you to confirm again.',
    done: {
      title: 'Prices changed for new subscribers',
      body: 'Existing subscribers keep their price. App Store changes with a start date apply from that date.',
    },
  },
  'play-listing': {
    target: 'Google Play',
    action: (n) => `Apply ${s(n, 'change')}`,
    note: 'Google Play usually shows listing changes within a few hours. Each field is changed only if it still matches what you see here.',
    done: { title: 'Applied on Google Play', body: 'The listing now matches the plan.' },
  },
  rollout: {
    target: 'the stores',
    action: (n) => `Apply ${s(n, 'change')}`,
    note: 'Pausing or halting takes effect within minutes. Completing a rollout can’t be undone, so it asks you to confirm again.',
    done: {
      title: 'Rollout changed',
      body: 'App Store Connect and Play Console show the new state within a few minutes.',
    },
  },
  'crash-fix': {
    target: 'a new branch in your repo',
    action: (n) => `Apply ${s(n, 'step')}`,
    note: 'Daybreak creates the branch in its own worktree folder, so your checkout, current branch and uncommitted work stay as they are. Nothing is pushed.',
    done: {
      title: 'Fix branch ready',
      body: 'Open the worktree from the step results, run your tests, then push it yourself if it looks right.',
    },
  },
  'store-setup': {
    target: 'App Store Connect',
    action: (n) => `Apply ${s(n, 'change')}`,
    note: 'Customers see nothing until Apple approves the new subscriptions together with an app version.',
    done: {
      title: 'Applied in App Store Connect',
      body: 'New subscriptions still need Apple’s review: submit them with your next app version.',
    },
  },
};

const FALLBACK: PlanCopy = {
  target: 'the store',
  action: (n) => `Apply ${s(n, 'change')}`,
  note: 'Steps already in place are skipped, and nothing existing is overwritten.',
  done: { title: 'Applied', body: 'Every change is in the audit log.' },
};

const PLAY_SETUP: PlanCopy = {
  target: 'Google Play',
  action: (n) => `Apply ${s(n, 'change')}`,
  note: 'Active base plans can be bought as soon as a release with your billing code is live. Prices that already exist are never changed.',
  done: {
    title: 'Applied in Google Play',
    body: 'The subscriptions are set up. Check them in Play Console under Monetize → Subscriptions.',
  },
};
const BOTH_SETUP: PlanCopy = {
  target: 'App Store Connect and Google Play',
  action: (n) => `Apply ${s(n, 'change')}`,
  note: 'On the App Store, customers see nothing until Apple approves the subscriptions with an app version. On Google Play, active base plans can be bought once your billing code is live.',
  done: {
    title: 'Applied in both stores',
    body: 'Submit the new App Store subscriptions with your next app version.',
  },
};

/** Store setup copy depends on which stores the plan touches. */
function storeSetupCopy(steps: Plan['steps']): PlanCopy | undefined {
  const play = steps.some((st) => st.kind.startsWith('play.'));
  if (!play) return COPY['store-setup'];
  return steps.some((st) => st.kind.startsWith('asc.')) ? BOTH_SETUP : PLAY_SETUP;
}

export const planCopy = (p: Pick<Plan, 'kind'> & { steps?: Plan['steps'] }): PlanCopy =>
  (p.kind === 'store-setup' && p.steps ? storeSetupCopy(p.steps) : COPY[p.kind]) ?? FALLBACK;
