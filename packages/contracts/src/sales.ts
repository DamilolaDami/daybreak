import { z } from 'zod';

const Int = z.number().int().safe();

/** An amount in one currency. Integer micros; currencies are never combined. */
export const MoneySchema = z.object({ currency: z.string().regex(/^[A-Z]{3}$/), micros: Int });
export type Money = z.infer<typeof MoneySchema>;

/**
 * One app's numbers from one Apple SALES/SUMMARY report. Mirrors the
 * connector's summary; the worker re-validates stored rows with this.
 */
export const SalesMetricsSchema = z.object({
  firstTimeDownloads: Int.nonnegative(),
  redownloads: Int.nonnegative(),
  updates: Int.nonnegative(),
  appRefundUnits: Int.nonnegative(),
  inAppPurchaseUnits: Int,
  otherUnits: Int,
  proceeds: z.array(MoneySchema),
  customerSales: z.array(MoneySchema),
  matchedRows: Int.nonnegative(),
  unquantifiedAdjustmentRows: Int.nonnegative(),
  moneyTotalsComplete: z.boolean(),
  /**
   * App units per version. Missing on days saved before versions were kept;
   * the sync fetches those days again once.
   */
  versions: z
    .array(z.object({ version: z.string().max(32), units: Int.nonnegative() }))
    .max(50)
    .optional(),
});
export type SalesMetrics = z.infer<typeof SalesMetricsSchema>;

/**
 * One calendar day for one app. `unavailable` means Apple had no report yet
 * (or none for that day); `missing` means Daybreak hasn't fetched it. Neither is zero.
 */
export const SalesDaySchema = z.object({
  date: z.iso.date(),
  status: z.enum(['available', 'unavailable', 'missing']),
  metrics: SalesMetricsSchema.nullable(),
});
export type SalesDay = z.infer<typeof SalesDaySchema>;

export const SalesTotalsSchema = z.object({
  firstTimeDownloads: Int,
  redownloads: Int,
  updates: Int,
  appRefundUnits: Int,
  inAppPurchaseUnits: Int,
  proceeds: z.array(MoneySchema),
  customerSales: z.array(MoneySchema),
  /** Days in the range Apple has published a report for. */
  daysAvailable: Int,
  /** False if any day had adjustments that couldn't be valued. */
  moneyComplete: z.boolean(),
});
export type SalesTotals = z.infer<typeof SalesTotalsSchema>;

/** Why there are no numbers, when there aren't. */
export const SalesSetupSchema = z.enum([
  'ready',
  /** The app isn't connected to this store. */
  'no_app_store',
  /** The App Store key has no vendor number saved. */
  'needs_vendor',
  /** The Google Play key has no reports bucket saved. */
  'needs_bucket',
]);

export const SalesStoreSchema = z.enum(['app_store', 'google_play']);
export type SalesStore = z.infer<typeof SalesStoreSchema>;

export const SalesSummarySchema = z.object({
  store: SalesStoreSchema,
  /** Stores this app is connected to, for the switcher. */
  stores: z.array(SalesStoreSchema),
  setup: SalesSetupSchema,
  credentialId: z.string().nullable(),
  /** Oldest first, one entry per day in the range, ending yesterday (UTC). */
  days: z.array(SalesDaySchema),
  totals: SalesTotalsSchema,
  /** The same number of days just before this range, for comparison. */
  previous: SalesTotalsSchema,
  lastSyncedAt: z.number().int().nullable(),
  lastError: z.string().nullable(),
});
export type SalesSummary = z.infer<typeof SalesSummarySchema>;

/** The Today card: the latest day with a published report, across apps. */
export const SalesOverviewSchema = z.object({
  configured: z.boolean(),
  date: z.iso.date().nullable(),
  firstTimeDownloads: Int,
  proceeds: z.array(MoneySchema),
  apps: z.array(
    z.object({ appId: z.string(), firstTimeDownloads: Int, proceeds: z.array(MoneySchema) }),
  ),
});
export type SalesOverview = z.infer<typeof SalesOverviewSchema>;

/** Apple's vendor number: digits only, from Payments and Financial Reports. */
export const VendorNumberSchema = z
  .string()
  .trim()
  .regex(/^\d{1,20}$/, 'Use the numeric vendor number from Payments and Financial Reports');

/** RevenueCat v2 secret key. Entered once in a masked field, sent to main, never shown again (ADR 0005). */
export const RevenueCatKeyInputSchema = z
  .string()
  .trim()
  .regex(/^sk_[A-Za-z0-9_-]{10,200}$/, 'Use a RevenueCat secret API key (it starts with sk_)');

export const SubscriptionMetricSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  unit: z.string().nullable(),
  period: z.string().nullable(),
  value: z.number(),
  updatedAt: z.number().nullable(),
});
export type SubscriptionMetric = z.infer<typeof SubscriptionMetricSchema>;

export const SubscriptionMetricsSchema = z.object({
  setup: z.enum(['ready', 'no_key', 'not_linked']),
  projectName: z.string().nullable(),
  /** As RevenueCat reports them; money in `currency`. */
  currency: z.string(),
  metrics: z.array(SubscriptionMetricSchema),
  fetchedAt: z.number().int().nullable(),
});
export type SubscriptionMetrics = z.infer<typeof SubscriptionMetricsSchema>;

/** Play Console → Download reports → "Copy Cloud Storage URI", or just the bucket name. */
export const PlayReportsBucketSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/^gs:\/\//, '').split('/')[0] ?? '')
  .pipe(
    z
      .string()
      .regex(
        /^pubsite_prod_(rev_)?[0-9a-z_]{6,60}$/,
        'Paste the Cloud Storage URI from Play Console → Download reports (gs://pubsite_prod_…)',
      ),
  );
