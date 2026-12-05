import type { Plan, RolloutChange, Rollouts } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';

/** Step kinds the worker applies for rollouts. */
export const ROLLOUT_STEP = {
  appStore: 'asc.phased.state',
  googlePlay: 'play.track.rollout',
} as const;

const pct = (f: number | null) => (f === null ? '?' : `${Math.round(f * 1000) / 10}%`);

/**
 * Turn rollout changes into a plan, diffed against the live state. Stopping a
 * rollout is the safe direction and needs one approval; anything that sends
 * the release to more people (complete, a larger share) is destructive and
 * needs the second confirmation.
 */
export function buildRolloutPlan(input: {
  appId: string;
  appName: string;
  state: Rollouts;
  changes: RolloutChange[];
  goal?: string;
  now?: number;
}): Plan {
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'rollout',
    title: `Change the rollout of ${input.appName}`,
    goal: input.goal ?? 'Change a staged rollout',
    ...(input.now !== undefined ? { now: input.now } : {}),
  });

  for (const c of input.changes) {
    if (c.store === 'app_store') {
      const p = input.state.appStore;
      if (!p)
        throw appError(
          'INVALID_INPUT',
          'There’s no App Store phased release to change. Call get_rollouts.',
        );
      const target = ({ pause: 'PAUSED', resume: 'ACTIVE', complete: 'COMPLETE' } as const)[
        c.action
      ];
      const where = `day ${p.currentDayNumber ?? '–'}, about ${p.percent}% of automatic updates`;
      plan.add({
        kind: ROLLOUT_STEP.appStore,
        input: { versionString: p.versionString, state: target },
        change: p.state === target ? 'unchanged' : 'update',
        destructive: target === 'COMPLETE' && p.state !== 'COMPLETE',
        group: `App Store · version ${p.versionString}`,
        title:
          p.state === target
            ? `The phased release is already ${target.toLowerCase()}`
            : {
                PAUSED: `Pause the phased release of ${p.versionString}`,
                ACTIVE: `Resume the phased release of ${p.versionString}`,
                COMPLETE: `Release ${p.versionString} to everyone now`,
              }[target],
        detail: {
          PAUSED: `Now ${p.state.toLowerCase()} (${where}). Automatic updates stop; people can still update by hand. A phased release can stay paused for up to 30 days in total.`,
          ACTIVE: `Now ${p.state.toLowerCase()} (${where}). Automatic updates continue on Apple’s 7-day schedule.`,
          COMPLETE: `Now ${p.state.toLowerCase()} (${where}). Every automatic update gets ${p.versionString} right away. This can’t be undone.`,
        }[target],
      });
      continue;
    }

    const releases = input.state.googlePlay;
    if (!releases)
      throw appError(
        'INVALID_INPUT',
        'This app isn’t connected to Google Play. Call get_rollouts.',
      );
    const r = c.versionCodes
      ? releases.find(
          (x) => [...x.versionCodes].sort().join() === [...(c.versionCodes ?? [])].sort().join(),
        )
      : releases.find((x) => x.status === 'inProgress' || x.status === 'halted');
    if (!r || r.status === 'completed' || r.status === 'draft')
      throw appError(
        'INVALID_INPUT',
        'There’s no staged Google Play rollout to change. Call get_rollouts.',
      );
    const label = r.name ?? r.versionCodes.join(', ');
    let target:
      | { status: 'halted' }
      | { status: 'inProgress'; userFraction: number }
      | { status: 'completed' };
    if (c.action === 'halt') target = { status: 'halted' };
    else if (c.action === 'complete') target = { status: 'completed' };
    else if (c.action === 'resume') {
      if (r.userFraction === null)
        throw appError('INVALID_INPUT', 'Set a share with set_fraction to resume this release.');
      target = { status: 'inProgress', userFraction: r.userFraction };
    } else {
      if (c.userFraction === undefined)
        throw appError('INVALID_INPUT', 'set_fraction needs userFraction, e.g. 0.2 for 20%.');
      target = { status: 'inProgress', userFraction: c.userFraction };
    }
    const same =
      r.status === target.status &&
      (target.status !== 'inProgress' || r.userFraction === target.userFraction);
    const widens =
      target.status === 'completed' ||
      (target.status === 'inProgress' &&
        (r.status === 'halted' || target.userFraction > (r.userFraction ?? 0)));
    const now = `${r.status === 'halted' ? 'Halted' : 'Rolling out'} at ${pct(r.userFraction)}`;
    plan.add({
      kind: ROLLOUT_STEP.googlePlay,
      input: { track: 'production', versionCodes: r.versionCodes, target },
      change: same ? 'unchanged' : 'update',
      destructive: !same && widens && c.action !== 'resume',
      group: `Google Play · ${label}`,
      title: same
        ? 'The rollout is already like this'
        : target.status === 'halted'
          ? `Halt the rollout of ${label}`
          : target.status === 'completed'
            ? `Release ${label} to everyone`
            : c.action === 'resume'
              ? `Resume the rollout of ${label} at ${pct(target.userFraction)}`
              : `Roll ${label} out to ${pct(target.userFraction)}`,
      detail:
        target.status === 'halted'
          ? `${now}. New installs and updates stop getting this version; people who have it keep it.`
          : target.status === 'completed'
            ? `${now}. Everyone gets this version. A completed release can’t be halted.`
            : `${now}. Google Play offers it to ${pct(target.userFraction)} of users.`,
    });
  }
  return plan.finalize();
}
