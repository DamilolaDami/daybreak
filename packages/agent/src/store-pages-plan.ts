import {
  EDITABLE_EVENT_STATES,
  EDITABLE_PAGE_STATES,
  EventDraftSchema,
  PageDraftSchema,
  STORE_PAGE_STEP,
  StorePageChangesSchema,
  type CustomProductPage,
  type InAppEvent,
  type PageTest,
  type Plan,
  type StorePageChanges,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { z } from 'zod';
import { PlanBuilder } from './plan-builder';

/** Step inputs, parsed again by the executors before anything is written. */
export const EventStepSchema = EventDraftSchema;
export const PageStepSchema = PageDraftSchema;
export const TestStateStepSchema = z.object({ testId: z.string().min(1), started: z.boolean() });
export const PromoteStepSchema = z.object({
  testId: z.string().min(1),
  treatmentId: z.string().min(1),
});

const words = (s: string) => s.replaceAll('_', ' ').toLowerCase();
const day = (iso: string) => iso.slice(0, 10);
const editable = (list: readonly string[], state: string | undefined) =>
  state !== undefined && list.includes(state);

/**
 * In-app events, custom product pages and product page test controls as one
 * plan (ADR 0029). Every id is checked against what the store has now, so a
 * plan never points at something that isn't there.
 */
export function buildStorePagesPlan(input: {
  appId: string;
  appName: string;
  existing: { events: InAppEvent[]; pages: CustomProductPage[]; tests: PageTest[] };
  changes: StorePageChanges;
}): Plan {
  const c = StorePageChangesSchema.parse(input.changes);
  const { events, pages, tests } = input.existing;
  if (!c.events.length && !c.pages.length && !c.tests.length && !c.applyTreatment)
    throw appError(
      'INVALID_INPUT',
      'Add an event, a page, a test to start or stop, or a treatment.',
    );
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'store-pages',
    title: `Update ${input.appName} events and product pages`,
    goal: 'Change in-app events, custom product pages and product page tests',
  });

  for (const e of c.events) {
    const found = e.eventId
      ? events.find((x) => x.id === e.eventId)
      : events.find((x) => x.referenceName === e.referenceName);
    if (e.eventId && !found) throw appError('NOT_FOUND', 'No in-app event with that id.');
    if (found && !editable(EDITABLE_EVENT_STATES, found.state))
      throw appError(
        'INVALID_INPUT',
        `“${found.referenceName}” is ${words(found.state)}; only draft or rejected events can change.`,
      );
    const s = e.schedule;
    plan.add({
      kind: STORE_PAGE_STEP.event,
      input: { ...e, ...(found ? { eventId: found.id } : {}) },
      change: found ? 'update' : 'create',
      group: 'In-app events',
      title: `${found ? 'Update' : 'Create'} in-app event “${e.referenceName}”`,
      detail: [
        `${words(e.badge)} · ${words(e.purpose)}${e.priority === 'HIGH' ? ' · high priority' : ''}`,
        `Published ${day(s.publishStart)}, runs ${day(s.eventStart)} to ${day(s.eventEnd)} in ${s.territories.length} ${s.territories.length === 1 ? 'territory' : 'territories'}`,
        ...e.localizations.map((l) => `${l.locale}: ${l.name} — ${l.shortDescription}`),
        'Add the event card image and submit it for review in App Store Connect.',
      ].join('\n'),
    });
  }

  for (const p of c.pages) {
    const found = p.pageId
      ? pages.find((x) => x.id === p.pageId)
      : pages.find((x) => x.name === p.name);
    if (p.pageId && !found) throw appError('NOT_FOUND', 'No custom product page with that id.');
    if (!found && p.visible)
      throw appError('INVALID_INPUT', 'A new page stays hidden until App Review approves it.');
    if (found && p.localizations.length && !editable(EDITABLE_PAGE_STATES, found.version?.state))
      throw appError(
        'INVALID_INPUT',
        `“${found.name}” has no version being prepared, so its text can’t change here.`,
      );
    const lines = [
      found && found.name !== p.name ? `Rename “${found.name}” → “${p.name}”` : null,
      found && p.visible !== undefined && p.visible !== found.visible
        ? p.visible
          ? 'Show the page (its link works)'
          : 'Hide the page (its link stops working)'
        : null,
      !found ? 'Starts from your live product page’s screenshots and text' : null,
      ...p.localizations.map((l) => {
        const before = found?.version?.localizations.find((x) => x.locale === l.locale);
        return before?.promotionalText === l.promotionalText
          ? null
          : `${l.locale} promotional text: ${l.promotionalText || '(empty)'}`;
      }),
    ].filter((x): x is string => x !== null);
    if (found && !lines.length) continue;
    plan.add({
      kind: STORE_PAGE_STEP.page,
      input: { ...p, ...(found ? { pageId: found.id } : {}) },
      change: found ? 'update' : 'create',
      group: 'Custom product pages',
      title: `${found ? 'Update' : 'Create'} custom product page “${p.name}”`,
      detail: [...lines, 'Keywords, screenshots and review stay in App Store Connect.'].join('\n'),
    });
  }

  const test = (id: string) => {
    const t = tests.find((x) => x.id === id);
    if (!t) throw appError('NOT_FOUND', 'No product page test with that id.');
    return t;
  };
  for (const t of c.tests) {
    const found = test(t.testId);
    const start = t.action === 'start';
    plan.add({
      kind: STORE_PAGE_STEP.testState,
      input: TestStateStepSchema.parse({ testId: found.id, started: start }),
      change: 'update',
      group: 'Product page tests',
      title: `${start ? 'Start' : 'Stop'} product page test “${found.name}”`,
      detail: start
        ? `Shows its treatments to ${found.trafficProportion ?? 'the chosen'}% of visitors. Apple must have accepted the test.`
        : 'Visitors go back to your default product page. A stopped test can’t start again.',
    });
  }
  if (c.applyTreatment) {
    const found = test(c.applyTreatment.testId);
    const treatment = found.treatments.find((x) => x.id === c.applyTreatment?.treatmentId);
    if (!treatment) throw appError('NOT_FOUND', `That treatment isn’t part of “${found.name}”.`);
    plan.add({
      kind: STORE_PAGE_STEP.promote,
      input: PromoteStepSchema.parse(c.applyTreatment),
      change: 'update',
      destructive: true,
      group: 'Product page tests',
      title: `Apply “${treatment.name}” to your product page`,
      detail: `Replaces your live product page’s screenshots, previews and promotional text with the “${treatment.name}” treatment of “${found.name}”.`,
    });
  }

  const result = plan.finalize();
  if (!result.steps.length) throw appError('INVALID_INPUT', 'Nothing to change.');
  return result;
}
