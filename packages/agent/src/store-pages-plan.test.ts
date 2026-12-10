import { describe, expect, it } from 'vitest';
import {
  STORE_PAGE_STEP,
  type CustomProductPage,
  type InAppEvent,
  type PageTest,
} from '@daybreak/contracts';
import { buildStorePagesPlan, EventStepSchema, PageStepSchema } from './store-pages-plan';

const event = {
  referenceName: 'Spring challenge',
  badge: 'CHALLENGE' as const,
  purpose: 'KEEP_ACTIVE_USERS_INFORMED' as const,
  purchaseRequirement: 'NO_COST_ASSOCIATED' as const,
  primaryLocale: 'en-US',
  schedule: {
    territories: ['USA', 'GBR'],
    publishStart: '2027-03-01T00:00:00Z',
    eventStart: '2027-03-08T00:00:00Z',
    eventEnd: '2027-03-15T00:00:00Z',
  },
  localizations: [
    {
      locale: 'en-US',
      name: 'Spring',
      shortDescription: 'Run every day',
      longDescription: 'A week of runs.',
    },
  ],
};
const draftEvent: InAppEvent = {
  id: 'ev1',
  referenceName: 'Spring challenge',
  state: 'DRAFT',
  badge: 'CHALLENGE',
  purpose: null,
  priority: null,
  purchaseRequirement: null,
  primaryLocale: 'en-US',
  deepLink: null,
  schedules: [],
  localizations: [],
};
const page: CustomProductPage = {
  id: 'p1',
  name: 'Runners',
  url: 'https://apps.apple.com/app/id1?ppid=p1',
  visible: false,
  version: {
    id: 'pv1',
    state: 'PREPARE_FOR_SUBMISSION',
    localizations: [{ id: 'pl1', locale: 'en-US', promotionalText: 'Old' }],
  },
};
const test: PageTest = {
  id: 't1',
  name: 'Icons',
  state: 'ACCEPTED',
  trafficProportion: 30,
  startDate: null,
  endDate: null,
  treatments: [{ id: 'tr1', name: 'Blue' }],
};
const base = {
  appId: '00000000-0000-4000-8000-0000000000a1',
  appName: 'Stride',
  existing: { events: [] as InAppEvent[], pages: [page], tests: [test] },
};

describe('store pages plan', () => {
  it('drafts a new event, a page change and test controls, with apply marked destructive', () => {
    const plan = buildStorePagesPlan({
      ...base,
      changes: {
        events: [event],
        pages: [
          {
            pageId: 'p1',
            name: 'Runners',
            visible: true,
            localizations: [{ locale: 'en-US', promotionalText: 'New' }],
          },
          { name: 'Walkers', localizations: [{ locale: 'en-US', promotionalText: 'For walkers' }] },
        ],
        tests: [{ testId: 't1', action: 'start' }],
        applyTreatment: { testId: 't1', treatmentId: 'tr1' },
      },
    });
    expect(plan.kind).toBe('store-pages');
    expect(plan.steps.map((s) => [s.kind, s.change, s.destructive])).toEqual([
      [STORE_PAGE_STEP.event, 'create', false],
      [STORE_PAGE_STEP.page, 'update', false],
      [STORE_PAGE_STEP.page, 'create', false],
      [STORE_PAGE_STEP.testState, 'update', false],
      [STORE_PAGE_STEP.promote, 'update', true],
    ]);
    expect(plan.steps[1]?.detail).toContain('Show the page');
    expect(plan.steps[1]?.detail).toContain('en-US promotional text: New');
    expect(plan.steps[3]?.detail).toContain('30% of visitors');
    for (const s of plan.steps.slice(0, 1))
      expect(() => EventStepSchema.parse(s.input)).not.toThrow();
    for (const s of plan.steps.slice(1, 3))
      expect(() => PageStepSchema.parse(s.input)).not.toThrow();
  });

  it('turns a same-named event into an update and skips a page with nothing new', () => {
    const plan = buildStorePagesPlan({
      ...base,
      existing: { ...base.existing, events: [draftEvent] },
      changes: {
        events: [event],
        pages: [
          {
            pageId: 'p1',
            name: 'Runners',
            localizations: [{ locale: 'en-US', promotionalText: 'Old' }],
          },
        ],
      },
    });
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0]).toMatchObject({ change: 'update', input: { eventId: 'ev1' } });
  });

  it('refuses ids that are not there, published events and bad schedules', () => {
    const go = (
      changes: Parameters<typeof buildStorePagesPlan>[0]['changes'],
      events = [] as InAppEvent[],
    ) => buildStorePagesPlan({ ...base, existing: { ...base.existing, events }, changes });
    expect(() => go({ tests: [{ testId: 'nope', action: 'stop' }] })).toThrow(
      'No product page test',
    );
    expect(() => go({ applyTreatment: { testId: 't1', treatmentId: 'x' } })).toThrow(
      'isn’t part of',
    );
    expect(() => go({ events: [event] }, [{ ...draftEvent, state: 'PUBLISHED' }])).toThrow(
      'published',
    );
    expect(() => go({ pages: [{ name: 'New', visible: true }] })).toThrow('stays hidden');
    expect(() =>
      go({
        events: [{ ...event, schedule: { ...event.schedule, eventEnd: '2027-03-01T00:00:00Z' } }],
      }),
    ).toThrow('end after it starts');
    expect(() => go({})).toThrow('Add an event');
  });
});
