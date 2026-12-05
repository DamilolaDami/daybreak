import { z } from 'zod';

const LocalPrice = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,2})?$/, 'A price in local currency like 199 or 4.49');

/**
 * Hand-picked prices for some territories, in each territory's own currency.
 * Everywhere else keeps the store's converted price. The stores use
 * different country codes, so each list is keyed the way its store expects.
 */
export const PriceOverridesSchema = z.object({
  appStore: z
    .array(
      z.object({
        territory: z
          .string()
          .regex(/^[A-Z]{3}$/, 'App Store territories are 3-letter codes like IND')
          .describe('App Store territory code (ISO 3166 alpha-3), e.g. IND, BRA, DEU'),
        price: LocalPrice.describe(
          'Customer price in that territory’s currency, an Apple price point',
        ),
      }),
    )
    .max(50)
    .default([]),
  googlePlay: z
    .array(
      z.object({
        region: z
          .string()
          .regex(/^[A-Z]{2}$/, 'Google Play regions are 2-letter codes like IN')
          .describe('Google Play region code (ISO 3166 alpha-2), e.g. IN, BR, DE'),
        price: LocalPrice.describe('Customer price in that region’s currency'),
      }),
    )
    .max(50)
    .default([]),
});
export type PriceOverrides = z.infer<typeof PriceOverridesSchema>;

/** A Google Play subscription as Daybreak reads it (read-only view). */
export const PlayCatalogSchema = z.array(
  z.object({
    productId: z.string(),
    title: z.string().nullable(),
    basePlans: z.array(
      z.object({
        basePlanId: z.string(),
        state: z.string(),
        /** ISO 8601 duration such as P1M, or null for prepaid plans. */
        billingPeriod: z.string().nullable(),
        /** US price like "9.99", or null when the US has no price. */
        usdPrice: z.string().nullable(),
        offerIds: z.array(z.string()),
      }),
    ),
  }),
);
export type PlayCatalog = z.infer<typeof PlayCatalogSchema>;

/** A new US price for new subscribers to one live subscription. */
export const PriceChangeSchema = z.object({
  productId: z.string().min(1).max(140),
  usdPrice: z
    .string()
    .regex(/^\d{1,4}\.\d{2}$/, 'A US price like 9.99')
    .describe('New US price; other territories get the store’s converted price'),
  stores: z.array(z.enum(['app_store', 'google_play'])).min(1),
  basePlanId: z
    .string()
    .max(63)
    .optional()
    .describe('Google Play base plan; only needed when the product has more than one'),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null)
    .describe('App Store only: start date (YYYY-MM-DD), or null for as soon as possible'),
});
export type PriceChange = z.infer<typeof PriceChangeSchema>;
