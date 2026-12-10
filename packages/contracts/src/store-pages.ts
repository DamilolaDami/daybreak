import { z } from 'zod';
import { Timestamp } from './entities';

/**
 * In-app events, custom product pages and product page test controls
 * (ADR 0029). Text and switches only: event media and page screenshots move
 * to Apple's asset library, so they stay in App Store Connect for now.
 */
export const STORE_PAGE_STEP = {
  event: 'asc.event.save',
  page: 'asc.cpp.save',
  testState: 'asc.ppo.state',
  promote: 'asc.ppo.apply',
} as const;

export const EVENT_BADGES = [
  'LIVE_EVENT',
  'PREMIERE',
  'CHALLENGE',
  'COMPETITION',
  'NEW_SEASON',
  'MAJOR_UPDATE',
  'SPECIAL_EVENT',
] as const;
export const EVENT_PURPOSES = [
  'APPROPRIATE_FOR_ALL_USERS',
  'ATTRACT_NEW_USERS',
  'KEEP_ACTIVE_USERS_INFORMED',
  'BRING_BACK_LAPSED_USERS',
] as const;
/** App Store Connect's limits for event text (App Store Connect Help). */
export const EVENT_TEXT_LIMITS = { name: 30, shortDescription: 50, longDescription: 120 } as const;
/** Same limit as the default product page's promotional text. */
export const PAGE_PROMO_LIMIT = 170;
/** Events and pages that can still be edited. */
export const EDITABLE_EVENT_STATES = ['DRAFT', 'REJECTED'] as const;
export const EDITABLE_PAGE_STATES = ['PREPARE_FOR_SUBMISSION', 'REJECTED'] as const;

const Locale = z.string().regex(/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/, 'Use a locale code like en-US.');
const Territory = z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter territory code like USA.');
const When = z.string().datetime({ offset: true });

// ── What the store has ─────────────────────────────────────────────────

export const InAppEventSchema = z.object({
  id: z.string(),
  referenceName: z.string(),
  state: z.string(),
  badge: z.string().nullable(),
  purpose: z.string().nullable(),
  priority: z.string().nullable(),
  purchaseRequirement: z.string().nullable(),
  primaryLocale: z.string().nullable(),
  deepLink: z.string().nullable(),
  schedules: z.array(
    z.object({
      territories: z.array(z.string()),
      publishStart: Timestamp.nullable(),
      eventStart: Timestamp.nullable(),
      eventEnd: Timestamp.nullable(),
    }),
  ),
  localizations: z.array(
    z.object({
      id: z.string(),
      locale: z.string(),
      name: z.string().nullable(),
      shortDescription: z.string().nullable(),
      longDescription: z.string().nullable(),
    }),
  ),
});
export type InAppEvent = z.infer<typeof InAppEventSchema>;

export const CustomProductPageSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string().nullable(),
  visible: z.boolean(),
  /** The newest version, whose text a plan can change while it is editable. */
  version: z
    .object({
      id: z.string(),
      state: z.string(),
      localizations: z.array(
        z.object({ id: z.string(), locale: z.string(), promotionalText: z.string().nullable() }),
      ),
    })
    .nullable(),
});
export type CustomProductPage = z.infer<typeof CustomProductPageSchema>;

export const PageTestSchema = z.object({
  id: z.string(),
  name: z.string(),
  state: z.string(),
  trafficProportion: z.number().int().nullable(),
  startDate: Timestamp.nullable(),
  endDate: Timestamp.nullable(),
  treatments: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type PageTest = z.infer<typeof PageTestSchema>;

// ── What an agent may propose ──────────────────────────────────────────

export const EventLocalizationDraftSchema = z.object({
  locale: Locale,
  name: z.string().trim().min(1).max(EVENT_TEXT_LIMITS.name),
  shortDescription: z.string().trim().min(1).max(EVENT_TEXT_LIMITS.shortDescription),
  longDescription: z.string().trim().min(1).max(EVENT_TEXT_LIMITS.longDescription),
});

export const EventDraftSchema = z
  .object({
    /** An existing event to change; leave out to create one. */
    eventId: z.string().min(1).optional(),
    referenceName: z.string().trim().min(1).max(64),
    badge: z.enum(EVENT_BADGES),
    purpose: z.enum(EVENT_PURPOSES),
    priority: z.enum(['HIGH', 'NORMAL']).default('NORMAL'),
    purchaseRequirement: z.enum(['NO_COST_ASSOCIATED', 'IN_APP_PURCHASE']),
    primaryLocale: Locale,
    deepLink: z.string().url().max(1024).optional(),
    schedule: z.object({
      territories: z.array(Territory).min(1).max(200),
      publishStart: When,
      eventStart: When,
      eventEnd: When,
    }),
    localizations: z.array(EventLocalizationDraftSchema).min(1).max(40),
  })
  .superRefine((e, ctx) => {
    const t = (s: string) => Date.parse(s);
    const { publishStart, eventStart, eventEnd } = e.schedule;
    if (t(publishStart) > t(eventStart))
      ctx.addIssue({ code: 'custom', message: 'The event must be published before it starts.' });
    if (t(eventStart) >= t(eventEnd))
      ctx.addIssue({ code: 'custom', message: 'The event must end after it starts.' });
    if (!e.localizations.some((l) => l.locale === e.primaryLocale))
      ctx.addIssue({ code: 'custom', message: 'Add text for the primary locale.' });
  });
export type EventDraft = z.infer<typeof EventDraftSchema>;

export const PageDraftSchema = z.object({
  /** An existing custom product page to change; leave out to create one. */
  pageId: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(64),
  /** Show or hide an existing page. New pages stay hidden until App Review approves them. */
  visible: z.boolean().optional(),
  localizations: z
    .array(z.object({ locale: Locale, promotionalText: z.string().trim().max(PAGE_PROMO_LIMIT) }))
    .max(40)
    .default([]),
});
export type PageDraft = z.infer<typeof PageDraftSchema>;

export const StorePageChangesSchema = z.object({
  events: z.array(EventDraftSchema).max(5).default([]),
  pages: z.array(PageDraftSchema).max(5).default([]),
  /** Start or stop product page tests. */
  tests: z
    .array(z.object({ testId: z.string().min(1), action: z.enum(['start', 'stop']) }))
    .max(3)
    .default([]),
  /** Put a test treatment's screenshots and text on the default product page. */
  applyTreatment: z.object({ testId: z.string().min(1), treatmentId: z.string().min(1) }).optional(),
});
export type StorePageChanges = z.input<typeof StorePageChangesSchema>;
