import { describe, expect, it } from 'vitest';
import type { Listing } from '@daybreak/contracts';
import { buildListingPlan, LISTING_STEP } from './listing-plan';

const APP = '00000000-0000-4000-8000-000000000001';
const version = (over: Partial<NonNullable<Listing['live']>>) => ({
  id: 'v',
  localizationId: 'vl',
  versionString: '1.0',
  state: 'READY_FOR_SALE',
  editable: false,
  locale: 'en-US',
  description: 'Old description text',
  keywords: 'meal,scan',
  promotionalText: 'Old promo',
  whatsNew: 'Fixes',
  supportUrl: null,
  marketingUrl: null,
  ...over,
});
const listing: Listing = {
  name: 'EatWise',
  subtitle: 'Old sub',
  primaryCategory: null,
  secondaryCategory: null,
  privacyPolicyUrl: null,
  iconUrl: null,
  live: version({}),
  next: version({
    id: 'v2',
    localizationId: 'vl2',
    versionString: '2.0',
    state: 'PREPARE_FOR_SUBMISSION',
    editable: true,
  }),
  nextInfo: {
    localizationId: 'il2',
    state: 'PREPARE_FOR_SUBMISSION',
    editable: true,
    name: 'EatWise',
    subtitle: 'Old sub',
  },
  screenshots: [],
  nextScreenshots: null,
};

describe('buildListingPlan', () => {
  it('makes one diffed step per field on the version being prepared', () => {
    const plan = buildListingPlan({
      appId: APP,
      appName: 'EatWise',
      listing,
      version: 'next',
      changes: {
        subtitle: 'Scan meals, eat better',
        description: 'Old description text',
        keywords: 'meal,scan,diet',
      },
    });
    expect(plan.title).toBe('Update the EatWise listing (version 2.0)');
    expect(
      plan.steps.map((s) => [s.group, s.change, (s.input as { target: string }).target]),
    ).toEqual([
      ['Subtitle · en-US', 'update', 'info'],
      ['Description · en-US', 'unchanged', 'version'],
      ['Keywords · en-US', 'update', 'version'],
    ]);
    expect(plan.steps[0]?.input).toMatchObject({
      localizationId: 'il2',
      field: 'subtitle',
      before: 'Old sub',
      after: 'Scan meals, eat better',
    });
    expect(plan.steps[0]?.detail).toBe('“Old sub” → “Scan meals, eat better”');
    expect(plan.steps.every((s) => s.kind === LISTING_STEP && !s.destructive)).toBe(true);
  });

  it('follows Apple’s rules: only promotional text on a live version', () => {
    expect(
      buildListingPlan({
        appId: APP,
        appName: 'EatWise',
        listing,
        version: 'live',
        changes: { promotionalText: 'New promo' },
      }).steps[0]?.input,
    ).toMatchObject({ localizationId: 'vl', before: 'Old promo' });
    expect(() =>
      buildListingPlan({
        appId: APP,
        appName: 'EatWise',
        listing,
        version: 'live',
        changes: { description: 'A new description' },
      }),
    ).toThrow(/only change on a version that is being prepared/);
    expect(() =>
      buildListingPlan({
        appId: APP,
        appName: 'EatWise',
        listing: { ...listing, nextInfo: null },
        version: 'next',
        changes: { name: 'New' },
      }),
    ).toThrow(/new app version is being prepared/);
  });
});
