import { ShipPromoteStepSchema, type Plan, type PlanStep } from '@daybreak/contracts';

/**
 * Plans whose steps run in order and depend on each other: shown as a
 * numbered timeline, all or nothing. Every other plan is a set of
 * independent changes the user can leave out one by one.
 */
const SEQUENCE = new Set([
  'ship',
  'build',
  'build_upload',
  'github_pr',
  'crash-fix',
  'repo-changes',
  'command',
  'command-setup',
  'analytics',
  'rollout',
]);

export const isSequence = (p: Pick<Plan, 'kind'>) => SEQUENCE.has(p.kind);

/** The steps that do something (the rest are already in place). */
export const actionable = (steps: PlanStep[]) => steps.filter((s) => s.change !== 'unchanged');

/** What a step is doing while it runs, when that takes a while. */
export const RUNNING_HINT: Record<string, string> = {
  'build.upload': 'Building a clean copy and uploading it. Large apps take 10–30 minutes.',
  'asc.ship.attach':
    'Waiting for Apple. You can close this: Daybreak attaches the build once Apple is done.',
  'github.pr.open': 'Pushing the branch and opening the pull request…',
};

/** The rollout share of a ship plan's production step, as a percent. */
export function rolloutPercent(steps: PlanStep[]): number | null {
  for (const s of steps) {
    const r = ShipPromoteStepSchema.safeParse(s.input);
    if (s.kind === 'play.ship.promote' && r.success) return Math.round(r.data.userFraction * 100);
  }
  return null;
}

/** "daybreak/fix-ckrecord-zone-not-found-7b3e0d1" → "daybreak/fix-ckrecord…7b3e0d1". */
export function shortenMiddle(text: string, max = 36) {
  if (text.length <= max) return text;
  const tail = Math.ceil(max / 3);
  return `${text.slice(0, max - tail - 1)}…${text.slice(-tail)}`;
}
