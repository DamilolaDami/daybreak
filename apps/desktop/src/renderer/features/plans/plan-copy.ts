import type { Plan, PlanStep } from '@daybreak/contracts';
import { rolloutPercent } from './plan-shape';

/** Wording that depends on what a plan does, so a reply plan never talks about subscriptions. */
export interface PlanCopy {
  /** Where the changes go. */
  target: string;
  /** The approve button: what pressing it does, for these included steps. */
  action: (n: number, steps: PlanStep[]) => string;
  /** What happens next, shown in the approve dialog. */
  note: string;
  /** Replaces the dialog's opening line, for plans that don't use a store key. */
  lead?: string;
  done: { title: string; body: string };
}

const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const COPY: Record<string, PlanCopy> = {
  release: {
    target: 'App Store Connect',
    action: (n, steps) =>
      steps.some((st) => st.kind === 'asc.release.submit')
        ? `Apply and submit for review`
        : `Apply ${s(n, 'step')}`,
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
    action: () => 'Create the fix branch',
    note: 'Daybreak creates the branch in its own worktree folder, so your checkout, current branch and uncommitted work stay as they are. Nothing is pushed.',
    done: {
      title: 'Fix branch ready',
      body: 'Open the worktree from the step results, run your tests, then push it yourself if it looks right.',
    },
  },
  github_pr: {
    target: 'GitHub',
    action: () => 'Push and open pull request',
    lead: 'Daybreak pushes the branch with your own git and opens the pull request with your GitHub CLI login. Only the commit shown here is pushed.',
    note: 'The push is never forced: if GitHub already has other commits on this branch, nothing is changed. A pull request that’s already open is reused.',
    done: {
      title: 'Pull request open',
      body: 'Open it from the step below, then review and merge it on GitHub.',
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
  note: 'Every applied step is recorded in the audit log.',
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

const SHIP_APP_STORE: PlanCopy = {
  target: 'App Store Connect',
  action: (_n, steps) =>
    steps.some((st) => st.kind === 'asc.release.submit')
      ? 'Build, upload and submit'
      : 'Build, upload and attach',
  note: 'Daybreak builds a clean copy of this commit, uploads it and waits for Apple to process it (up to an hour). If Apple is slower, apply the plan again and it carries on. A submission can be withdrawn until review starts.',
  done: {
    title: 'Shipped to App Review',
    body: 'Apple usually reviews within a day. You choose when it goes live.',
  },
};
const SHIP_PLAY: PlanCopy = {
  target: 'Google Play',
  action: (_n, steps) => {
    const pct = rolloutPercent(steps);
    return pct === null || pct === 100
      ? 'Build and release to everyone'
      : `Build and release to ${pct}%`;
  },
  note: 'Daybreak builds a clean copy of this commit, uploads it to internal testing, then releases it to production. You can halt or widen the rollout afterwards.',
  done: {
    title: 'Rolling out on Google Play',
    body: 'Widen, halt or complete it from the app’s rollout controls.',
  },
};

/** Store setup copy depends on which stores the plan touches. */
function storeSetupCopy(steps: Plan['steps']): PlanCopy | undefined {
  const play = steps.some((st) => st.kind.startsWith('play.'));
  if (!play) return COPY['store-setup'];
  return steps.some((st) => st.kind.startsWith('asc.')) ? BOTH_SETUP : PLAY_SETUP;
}

export const planCopy = (p: Pick<Plan, 'kind'> & { steps?: Plan['steps'] }): PlanCopy => {
  if (p.kind === 'store-setup' && p.steps) return storeSetupCopy(p.steps) ?? FALLBACK;
  if (p.kind === 'ship')
    return p.steps?.some((st) => st.kind.startsWith('play.')) ? SHIP_PLAY : SHIP_APP_STORE;
  return COPY[p.kind] ?? FALLBACK;
};
