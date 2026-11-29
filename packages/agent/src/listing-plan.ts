import type { Listing, ListingChanges, ListingField, Plan } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';

export const LISTING_STEP = 'asc.listing.update';

const LABEL: Record<ListingField, string> = {
  name: 'App name',
  subtitle: 'Subtitle',
  promotionalText: 'Promotional text',
  description: 'Description',
  keywords: 'Keywords',
  whatsNew: 'What’s New',
};
const ORDER: ListingField[] = [
  'name',
  'subtitle',
  'promotionalText',
  'description',
  'keywords',
  'whatsNew',
];

const short = (s: string | null, n = 90) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > n ? `“${t.slice(0, n - 1)}…”` : `“${t}”`) : 'empty';
};

/**
 * One step per changed field, diffed against the listing as read just now.
 * Enforces Apple's rules on what is editable, so the plan never asks App
 * Store Connect for something it will refuse.
 */
export function buildListingPlan(input: {
  appId: string;
  appName: string;
  listing: Listing;
  version: 'live' | 'next';
  changes: ListingChanges;
  goal?: string;
}): Plan {
  const { listing: l, changes } = input;
  const v = input.version === 'next' ? l.next : l.live;
  if (!v)
    throw appError(
      'INVALID_INPUT',
      input.version === 'next'
        ? 'There is no version being prepared. Create one in App Store Connect first.'
        : 'This app has no live version.',
    );

  if (!l.live && changes.whatsNew !== undefined) {
    throw appError(
      'INVALID_INPUT',
      'Apple doesn’t allow What’s New on an app’s first version. Leave whatsNew out.',
    );
  }

  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'listing',
    title: `Update the ${input.appName} listing (${input.version === 'next' ? `version ${v.versionString}` : 'live'})`,
    goal: input.goal ?? 'Update App Store listing text',
  });

  let count = 0;
  for (const field of ORDER) {
    const after = changes[field];
    if (after === undefined) continue;
    const isInfo = field === 'name' || field === 'subtitle';
    let target: 'version' | 'info';
    let localizationId: string | null;
    let before: string | null;

    if (isInfo) {
      if (!l.nextInfo?.editable || !l.nextInfo.localizationId) {
        throw appError(
          'INVALID_INPUT',
          `${LABEL[field]} can only change while a new app version is being prepared in App Store Connect.`,
        );
      }
      target = 'info';
      localizationId = l.nextInfo.localizationId;
      before = l.nextInfo[field];
    } else {
      if (field !== 'promotionalText' && !v.editable) {
        throw appError(
          'INVALID_INPUT',
          `${LABEL[field]} can only change on a version that is being prepared (version ${v.versionString} is ${v.state.replaceAll('_', ' ').toLowerCase()}).`,
        );
      }
      if (!v.localizationId)
        throw appError('NOT_FOUND', 'This version has no localization to edit.');
      target = 'version';
      localizationId = v.localizationId;
      before = v[field];
    }

    const same = (before ?? '') === after;
    plan.add({
      kind: LISTING_STEP,
      input: { target, localizationId, field, before, after, label: LABEL[field] },
      change: same ? 'unchanged' : 'update',
      group: `${LABEL[field]}${v.locale ? ` · ${v.locale}` : ''}`,
      title: same ? `${LABEL[field]} is already this` : `Change the ${LABEL[field].toLowerCase()}`,
      detail: same ? 'Nothing to change.' : `${short(before)} → ${short(after)}`,
    });
    count++;
  }
  if (count === 0) throw appError('INVALID_INPUT', 'Nothing to change.');
  return plan.finalize();
}
