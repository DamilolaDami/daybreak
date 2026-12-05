import type { Plan, PlayListing, PlayListingChanges } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';

export const PLAY_LISTING_STEP = 'play.listing.field';

const FIELDS = [
  ['title', 'App name'],
  ['shortDescription', 'Short description'],
  ['fullDescription', 'Full description'],
] as const;

const quoted = (t: string) => (t ? `“${t}”` : 'empty');

/** One step per changed field of one language's Google Play listing. */
export function buildPlayListingPlan(input: {
  appId: string;
  appName: string;
  listings: PlayListing[];
  changes: PlayListingChanges;
  goal?: string;
  now?: number;
}): Plan {
  const { changes } = input;
  const live = input.listings.find((l) => l.language === changes.language);
  if (!live)
    throw appError(
      'INVALID_INPUT',
      `There’s no ${changes.language} listing on Google Play. Languages: ${input.listings.map((l) => l.language).join(', ') || 'none'}. Add a new language in Play Console first.`,
    );
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'play-listing',
    title: `Update the ${input.appName} Google Play listing (${changes.language})`,
    goal: input.goal ?? 'Update the Google Play listing',
    ...(input.now !== undefined ? { now: input.now } : {}),
  });
  for (const [field, label] of FIELDS) {
    const after = changes[field];
    if (after === undefined) continue;
    const before = live[field];
    plan.add({
      kind: PLAY_LISTING_STEP,
      input: { language: changes.language, field, before, after },
      change: before === after ? 'unchanged' : 'update',
      group: `Google Play · ${changes.language}`,
      title:
        before === after ? `${label} is already like this` : `Change the ${label.toLowerCase()}`,
      detail: `${quoted(before)} → ${quoted(after)}`,
    });
  }
  const finished = plan.finalize();
  if (!finished.steps.length) throw appError('INVALID_INPUT', 'No listing fields to change.');
  return finished;
}
