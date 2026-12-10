import { PreferencesSchema, PreferencesPatchSchema, DEFAULT_PREFERENCES } from './preferences';
import { SoundPreferencesSchema, SoundPreferencesPatchSchema } from './sounds';
import { z } from 'zod';
import { ReviewCategorySchema } from './reviews';
import { PriceOverridesSchema } from './subscriptions';

/** UTC epoch milliseconds. Format only in the UI. */
export const Timestamp = z.number().int().nonnegative();

export const StoreSchema = z.enum(['app_store', 'google_play']);
export type Store = z.infer<typeof StoreSchema>;

export const AppSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  bundleId: z.string().nullable(),
  packageName: z.string().nullable(),
  ascAppId: z.string().nullable(),
  ascCredentialId: z.string().nullable(),
  playCredentialId: z.string().nullable(),
  repoPath: z.string().nullable(),
  createdAt: Timestamp,
});
export type App = z.infer<typeof AppSchema>;

export const ReviewStatusSchema = z.enum(['new', 'drafted', 'replied', 'ignored']);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const ReviewSchema = z.object({
  id: z.string().uuid(),
  appId: z.string().uuid(),
  store: StoreSchema,
  storeReviewId: z.string(),
  rating: z.number().int().min(1).max(5),
  title: z.string().nullable(),
  body: z.string(),
  locale: z.string().nullable(),
  territory: z.string().nullable(),
  appVersion: z.string().nullable(),
  author: z.string().nullable(),
  createdAt: Timestamp,
  status: ReviewStatusSchema,
  updatedAt: Timestamp.optional(),
  category: ReviewCategorySchema.nullable().optional(),
});
export type Review = z.infer<typeof ReviewSchema>;

export const PlanStatusSchema = z.enum([
  'draft',
  'approved',
  'running',
  'succeeded',
  'partial',
  'failed',
  'discarded',
]);
export type PlanStatus = z.infer<typeof PlanStatusSchema>;

export const StepStatusSchema = z.enum(['pending', 'running', 'done', 'failed', 'skipped']);
export type StepStatus = z.infer<typeof StepStatusSchema>;

export const PlanStepSchema = z.object({
  id: z.string().uuid(),
  ordinal: z.number().int().nonnegative(),
  kind: z.string(),
  input: z.unknown(),
  destructive: z.boolean(),
  status: StepStatusSchema,
  /** One line for the review screen: "Create subscription Pro Monthly". */
  title: z.string(),
  /** The before → after, in words: "$9.99 / month · 1-week free trial". */
  detail: z.string(),
  /** What applying does compared with the store today. */
  change: z.enum(['create', 'update', 'unchanged']),
  /** Steps are grouped by this on the review screen (e.g. the product). */
  group: z.string(),
  result: z.unknown().optional(),
  error: z.unknown().optional(),
});
export type PlanStep = z.infer<typeof PlanStepSchema>;

export const PlanSchema = z.object({
  id: z.string().uuid(),
  appId: z.string().uuid(),
  kind: z.string(),
  title: z.string(),
  goal: z.string(),
  status: PlanStatusSchema,
  steps: z.array(PlanStepSchema),
  /** Destructive steps the user confirmed a second time. */
  confirmedDestructive: z.array(z.string()),
  createdAt: Timestamp,
  approvedAt: Timestamp.nullable(),
});
export type Plan = z.infer<typeof PlanSchema>;

export const PlanSummarySchema = z.object({
  id: z.string().uuid(),
  appId: z.string().uuid(),
  kind: z.string(),
  title: z.string(),
  status: PlanStatusSchema,
  createdAt: Timestamp,
  steps: z.number().int(),
  done: z.number().int(),
  failed: z.number().int(),
});
export type PlanSummary = z.infer<typeof PlanSummarySchema>;

// ── Store setup ─────────────────────────────────────────────────────────

export const SubscriptionPeriodSchema = z.enum([
  'ONE_WEEK',
  'ONE_MONTH',
  'TWO_MONTHS',
  'THREE_MONTHS',
  'SIX_MONTHS',
  'ONE_YEAR',
]);
export const OfferDurationSchema = z.enum([
  'THREE_DAYS',
  'ONE_WEEK',
  'TWO_WEEKS',
  'ONE_MONTH',
  'TWO_MONTHS',
  'THREE_MONTHS',
  'SIX_MONTHS',
  'ONE_YEAR',
]);

/** What an agent (or the user) proposes for one app's subscriptions. */
export const SubscriptionSetupSchema = z.object({
  group: z.object({
    referenceName: z.string().trim().min(1).max(64).describe('Internal group name, e.g. "Pro"'),
    displayName: z
      .string()
      .trim()
      .min(1)
      .max(75)
      .describe('Customer-facing group name, e.g. "Lunomeal Pro"'),
  }),
  subscriptions: z
    .array(
      z.object({
        productId: z
          .string()
          .trim()
          .regex(/^[A-Za-z0-9._]{1,100}$/, 'Product IDs use letters, digits, dots and underscores')
          .describe('Must match the id in the app code, e.g. com.example.pro.monthly'),
        name: z
          .string()
          .trim()
          .min(1)
          .max(64)
          .describe('Internal reference name, e.g. "Pro Monthly"'),
        displayName: z
          .string()
          .trim()
          .min(1)
          .max(35)
          .describe('Shown to customers, max 35 characters'),
        description: z
          .string()
          .trim()
          .min(1)
          .max(55)
          .describe('Shown to customers, max 55 characters'),
        period: SubscriptionPeriodSchema,
        usdPrice: z
          .string()
          .regex(/^\d{1,4}\.\d{2}$/, 'A US price like 9.99')
          .describe('US price; other territories use Apple’s equalized prices'),
        level: z.number().int().min(1).max(20).default(1).describe('1 = highest tier in the group'),
        familySharable: z.boolean().default(false),
        freeTrial: OfferDurationSchema.nullable()
          .default(null)
          .describe('Free-trial length for new subscribers, or null for none'),
        priceOverrides: PriceOverridesSchema.optional().describe(
          'Optional local prices for a few territories; everywhere else gets the converted US price',
        ),
      }),
    )
    .min(1)
    .max(10),
  locale: z.string().default('en-US'),
  stores: z
    .array(StoreSchema)
    .min(1)
    .default(['app_store'])
    .describe('Which stores to set up: app_store, google_play or both'),
});
export type SubscriptionSetup = z.infer<typeof SubscriptionSetupSchema>;

export const CatalogSchema = z.array(
  z.object({
    id: z.string(),
    referenceName: z.string(),
    displayName: z.string().nullable(),
    subscriptions: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        productId: z.string(),
        period: SubscriptionPeriodSchema.nullable(),
        state: z.string(),
        level: z.number().nullable(),
        usdPrice: z.string().nullable(),
        introOffer: z
          .object({ mode: z.string(), duration: z.string(), periods: z.number() })
          .nullable(),
      }),
    ),
  }),
);
export type Catalog = z.infer<typeof CatalogSchema>;

const ListingVersionSchema = z.object({
  id: z.string(),
  localizationId: z.string().nullable(),
  versionString: z.string(),
  state: z.string(),
  editable: z.boolean(),
  locale: z.string().nullable(),
  description: z.string().nullable(),
  keywords: z.string().nullable(),
  promotionalText: z.string().nullable(),
  whatsNew: z.string().nullable(),
  supportUrl: z.string().nullable(),
  marketingUrl: z.string().nullable(),
});

const ScreenshotSetsSchema = z.array(
  z.object({
    displayType: z.string(),
    /** "iPhone 6.7″", "iPad 12.9″", "Mac"… */
    label: z.string(),
    urls: z.array(z.object({ url: z.string(), width: z.number(), height: z.number() })),
  }),
);

/** The App Store listing as it is in App Store Connect (read-only). */
export const ListingSchema = z.object({
  name: z.string().nullable(),
  subtitle: z.string().nullable(),
  primaryCategory: z.string().nullable(),
  secondaryCategory: z.string().nullable(),
  privacyPolicyUrl: z.string().nullable(),
  iconUrl: z.string().nullable(),
  live: ListingVersionSchema.nullable(),
  next: ListingVersionSchema.nullable(),
  nextInfo: z
    .object({
      localizationId: z.string().nullable(),
      state: z.string(),
      editable: z.boolean(),
      name: z.string().nullable(),
      subtitle: z.string().nullable(),
    })
    .nullable(),
  /** The live version's screenshots (or the next one's if never released). */
  screenshots: ScreenshotSetsSchema,
  /** The version being prepared, when there is also a live one: new uploads land here. */
  nextScreenshots: ScreenshotSetsSchema.nullable(),
});
export type Listing = z.infer<typeof ListingSchema>;

export const BuildSchema = z.object({
  id: z.string(),
  buildNumber: z.string(),
  version: z.string().nullable(),
  uploadedAt: z.number().nullable(),
  expiresAt: z.number().nullable(),
  expired: z.boolean(),
  processingState: z.string(),
  usesNonExemptEncryption: z.boolean().nullable(),
  iconUrl: z.string().nullable(),
  internalState: z.string().nullable(),
  externalState: z.string().nullable(),
  betaReviewState: z.string().nullable(),
  betaGroupIds: z.array(z.string()),
  appStoreVersionId: z.string().nullable(),
  whatToTest: z.string().nullable(),
});
export type Build = z.infer<typeof BuildSchema>;

export const BetaGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  internal: z.boolean(),
  hasAccessToAllBuilds: z.boolean(),
  publicLink: z.string().nullable(),
  testers: z.number().nullable(),
});
export type BetaGroup = z.infer<typeof BetaGroupSchema>;

export const NextVersionSchema = z
  .object({
    id: z.string(),
    versionString: z.string(),
    state: z.string(),
    editable: z.boolean(),
    buildId: z.string().nullable(),
  })
  .nullable();
export type NextVersion = z.infer<typeof NextVersionSchema>;

/** What to do with one build. Every field is optional; at least one is set. */
export const BuildActionsSchema = z
  .object({
    buildId: z.string().min(1),
    attachToNextVersion: z
      .boolean()
      .optional()
      .describe('Attach to the App Store version being prepared'),
    usesNonExemptEncryption: z
      .boolean()
      .optional()
      .describe(
        'Export compliance answer: does the app use non-exempt encryption? Most apps: false',
      ),
    addToGroups: z.array(z.string()).max(20).optional().describe('TestFlight beta group ids'),
    whatToTest: z
      .string()
      .trim()
      .max(4000)
      .optional()
      .describe('TestFlight “What to Test” (en-US)'),
    submitForBetaReview: z
      .boolean()
      .optional()
      .describe('Needed before external testers get the build'),
  })
  .refine(
    (a) =>
      a.attachToNextVersion ||
      a.usesNonExemptEncryption !== undefined ||
      (a.addToGroups?.length ?? 0) > 0 ||
      a.whatToTest !== undefined ||
      a.submitForBetaReview,
    'Choose at least one action',
  );
export type BuildActions = z.infer<typeof BuildActionsSchema>;

/** Replies to post, one per review. Apple allows 5970 characters, Google 350. */
export const ReviewRepliesSchema = z
  .array(
    z.object({
      reviewId: z.string().uuid().describe('Daybreak review id from search_reviews'),
      body: z.string().trim().min(2).max(5970),
    }),
  )
  .min(1)
  .max(50);
export type ReviewReplies = z.infer<typeof ReviewRepliesSchema>;

/** Apple's character limits for listing text. */
export const LISTING_LIMITS = {
  name: 30,
  subtitle: 30,
  promotionalText: 170,
  description: 4000,
  keywords: 100,
  whatsNew: 4000,
} as const;
export const ListingFieldSchema = z.enum([
  'name',
  'subtitle',
  'promotionalText',
  'description',
  'keywords',
  'whatsNew',
]);
export type ListingField = z.infer<typeof ListingFieldSchema>;

/** Proposed listing text, by field. Validated against Apple's limits. */
export const ListingChangesSchema = z
  .object({
    name: z.string().trim().min(1).max(LISTING_LIMITS.name),
    subtitle: z.string().trim().max(LISTING_LIMITS.subtitle),
    promotionalText: z.string().trim().max(LISTING_LIMITS.promotionalText),
    description: z.string().trim().min(10).max(LISTING_LIMITS.description),
    keywords: z
      .string()
      .trim()
      .max(LISTING_LIMITS.keywords)
      .describe('Comma-separated, no spaces after commas'),
    whatsNew: z.string().trim().max(LISTING_LIMITS.whatsNew),
  })
  .partial()
  .refine((c) => Object.keys(c).length > 0, 'Change at least one field');
export type ListingChanges = z.infer<typeof ListingChangesSchema>;

export const PlanRunSchema = z.object({
  planId: z.string().uuid(),
  status: z.enum(['succeeded', 'partial', 'failed']),
  finishedAt: Timestamp,
});
export type PlanRun = z.infer<typeof PlanRunSchema>;

/** What the UI is allowed to know about a secret. Never the value. */
export const CredentialSummarySchema = z.object({
  id: z.string(),
  kind: z.enum(['asc', 'play', 'sentry', 'revenuecat', 'github', 'llm', 'apple_ads']),
  label: z.string(),
  last4: z.string().length(4),
  /** Non-secret description, e.g. "Key 2X9R4HXF34 · Issuer 69a6de7f…". */
  detail: z.string(),
  addedAt: Timestamp,
  /** App Store keys only: Apple's vendor number for sales reports (not a secret). */
  vendorNumber: z.string().nullable().default(null),
  /** Google Play keys only: the Cloud Storage bucket Play writes reports to (not a secret). */
  reportsBucket: z.string().nullable().default(null),
});
export type CredentialSummary = z.infer<typeof CredentialSummarySchema>;

/** Apple's App Store version text fields a release can set (one locale). */
export const ReleaseTextSchema = z.object({
  whatsNew: z.string().trim().max(4000).optional(),
  description: z.string().trim().min(10).max(4000).optional(),
  keywords: z.string().trim().max(100).optional(),
  promotionalText: z.string().trim().max(170).optional(),
  supportUrl: z.string().url().max(500).optional(),
  marketingUrl: z.string().url().max(500).optional(),
});

/**
 * Everything from "new version" to "submitted for review", as one request.
 * Fields left out are left as they are in App Store Connect. A demo-account
 * password is deliberately absent: it never passes through an agent.
 */
export const ReleaseSchema = z.object({
  versionString: z
    .string()
    .regex(/^\d+(\.\d+){0,2}$/, 'Use a version like 2.1 or 2.1.0')
    .describe('The App Store version, e.g. "2.1.0". Created if it does not exist.'),
  locale: z.string().min(2).max(10).default('en-US'),
  buildId: z
    .string()
    .min(1)
    .optional()
    .describe('Build to attach (from get_builds), same version string'),
  usesNonExemptEncryption: z
    .boolean()
    .optional()
    .describe('Export compliance for that build if not answered yet. Most apps: false'),
  text: ReleaseTextSchema.optional(),
  releaseType: z
    .enum(['MANUAL', 'AFTER_APPROVAL'])
    .optional()
    .describe('AFTER_APPROVAL releases as soon as Apple approves; MANUAL waits for the user'),
  phasedRelease: z.boolean().optional().describe('Roll out to users over 7 days'),
  copyright: z.string().trim().min(4).max(200).optional().describe('E.g. "2026 Jane Doe"'),
  reviewContact: z
    .object({
      firstName: z.string().trim().min(1).max(100),
      lastName: z.string().trim().min(1).max(100),
      phone: z.string().trim().min(5).max(40),
      email: z.string().email(),
    })
    .optional(),
  reviewNotes: z.string().trim().max(4000).optional().describe('Notes for the App Review team'),
  demoAccountRequired: z.boolean().optional(),
  demoAccountName: z.string().trim().max(200).optional(),
  submit: z.boolean().default(false).describe('Submit the version for App Review as the last step'),
});
export type Release = z.infer<typeof ReleaseSchema>;
export type ReleaseInput = z.input<typeof ReleaseSchema>;

export const ReadinessCheckSchema = z.object({
  id: z.string(),
  label: z.string(),
  status: z.enum(['ok', 'missing', 'warning']),
  detail: z.string(),
  fix: z.enum(['agent', 'user']).nullable(),
});
export const ReadinessSchema = z.object({
  version: z
    .object({ id: z.string(), versionString: z.string(), state: z.string(), editable: z.boolean() })
    .nullable(),
  checks: z.array(ReadinessCheckSchema),
  ready: z.boolean(),
});
export type Readiness = z.infer<typeof ReadinessSchema>;
export type ReadinessCheck = z.infer<typeof ReadinessCheckSchema>;

/** App-wide preferences kept in the database (not secrets). */
const CapMicros = z.number().int().min(0).max(10_000_000_000);
export const AppSettingsSchema = z
  .object({
    /** Monthly model budget in integer micros of USD. Scheduled jobs pause at the cap. */
    monthlyCapMicros: CapMicros,
    /** Native notification for new reviews (only while Daybreak is in the background). */
    notifyReviews: z.boolean().default(true),
    /** Native notification when a plan finishes applying or fails. */
    notifyPlans: z.boolean().default(true),
    /** Native notification when a crash spikes or a new one appears (Sentry). */
    notifyCrashes: z.boolean().default(true),
    /** Native notification when a build finishes processing or App Review moves on. */
    notifyStore: z.boolean().default(true),
    /** Show the brief in the macOS menu bar (the system tray elsewhere). */
    menuBarBrief: z.boolean().default(true),
    /** First-run setup finished (or skipped). Apps alone never re-open it. */
    onboarded: z.boolean().default(false),
  })
  .extend(SoundPreferencesSchema.shape)
  .extend(PreferencesSchema.shape);
export type AppSettings = z.infer<typeof AppSettingsSchema>;
export const DEFAULT_SETTINGS: AppSettings = {
  ...DEFAULT_PREFERENCES,
  monthlyCapMicros: 20_000_000,
  notifyReviews: true,
  notifyPlans: true,
  notifyCrashes: true,
  notifyStore: true,
  menuBarBrief: true,
  onboarded: false,
  agentFinishedSound: 'soft-chime',
  agentQuestionSound: 'question',
  soundVolume: 50,
};
/** A partial update. No defaults here, so changing one setting never resets another. */
export const AppSettingsPatchSchema = z
  .object({
    monthlyCapMicros: CapMicros.optional(),
    notifyReviews: z.boolean().optional(),
    notifyPlans: z.boolean().optional(),
    notifyCrashes: z.boolean().optional(),
    notifyStore: z.boolean().optional(),
    menuBarBrief: z.boolean().optional(),
    onboarded: z.boolean().optional(),
  })
  .extend(SoundPreferencesPatchSchema.shape)
  .extend(PreferencesPatchSchema.shape);

export const SettingsViewSchema = AppSettingsSchema.extend({
  /** Spent this calendar month (UTC), integer micros. */
  spentMicros: z.number().int().nonnegative(),
  monthStart: Timestamp,
});
export type SettingsView = z.infer<typeof SettingsViewSchema>;
