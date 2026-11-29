import { describe, expect, it } from 'vitest';
import type { Plan } from '@daybreak/contracts';
import { buildListingRevertPlan, revertOf } from './listing-revert';
import { LISTING_STEP } from './listing-plan';

const APP = '00000000-0000-4000-8000-0000000000a1';
const step = (
  i: number,
  over: Partial<Plan['steps'][number]> & { input: unknown },
): Plan['steps'][number] => ({
  id: `00000000-0000-4000-8000-00000000000${i}`,
  ordinal: i,
  kind: LISTING_STEP,
  destructive: false,
  status: 'done',
  title: 'Change it',
  detail: '',
  change: 'update',
  group: 'Subtitle · en-US',
  result: { changed: true },
  ...over,
});
const applied: Plan = {
  id: '00000000-0000-4000-8000-0000000000p1',
  appId: APP,
  kind: 'listing',
  title: 'Update the EatWise listing (live)',
  goal: 'x',
  status: 'succeeded',
  confirmedDestructive: [],
  createdAt: 1,
  approvedAt: 2,
  steps: [
    step(1, {
      input: {
        target: 'info',
        localizationId: 'L1',
        field: 'subtitle',
        before: 'Eat well',
        after: 'Eat well, live long',
        label: 'Subtitle',
      },
    }),
    step(2, {
      result: { changed: false },
      input: {
        target: 'version',
        localizationId: 'L2',
        field: 'keywords',
        before: 'a',
        after: 'a',
        label: 'Keywords',
      },
    }),
    step(3, {
      status: 'skipped',
      input: {
        target: 'version',
        localizationId: 'L2',
        field: 'description',
        before: 'x',
        after: 'y',
        label: 'Description',
      },
    }),
  ],
};

describe('undo a listing edit', () => {
  it('swaps before and after for the fields that actually changed', () => {
    const p = buildListingRevertPlan(applied);
    expect(p.status).toBe('draft');
    expect(p.title).toBe('Undo “Update the EatWise listing (live)”');
    expect(p.steps).toHaveLength(1);
    expect(p.steps[0]?.input).toEqual({
      target: 'info',
      localizationId: 'L1',
      field: 'subtitle',
      before: 'Eat well, live long',
      after: 'Eat well',
      label: 'Subtitle',
      revertOf: applied.id,
    });
    expect(p.steps[0]?.detail).toBe('“Eat well, live long” → “Eat well”');
    expect(revertOf(p)).toBe(applied.id);
    expect(revertOf(applied)).toBeNull();
  });

  it('refuses plans that are not applied listing edits', () => {
    expect(() => buildListingRevertPlan({ ...applied, status: 'draft' })).toThrow(/applied/);
    expect(() => buildListingRevertPlan({ ...applied, kind: 'release' })).toThrow(/listing/);
    expect(() => buildListingRevertPlan({ ...applied, steps: applied.steps.slice(1) })).toThrow(
      /nothing to undo/,
    );
  });
});
