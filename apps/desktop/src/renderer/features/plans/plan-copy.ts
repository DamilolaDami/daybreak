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

export const planCopy = (p: Pick<Plan, 'kind'>): PlanCopy => COPY[p.kind] ?? FALLBACK;
