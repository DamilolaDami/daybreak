import { z } from 'zod';

/** One App Store territory's traffic and whether your page speaks its language. */
export const MarketSchema = z.object({
  /** Apple's Territory value as reported, usually a two-letter code. */
  territory: z.string(),
  /** ISO 3166 two-letter code when known, e.g. "DE" (for the flag). */
  code: z.string().length(2).nullable(),
  /** Country name in English, or the raw value when unknown. */
  name: z.string(),
  impressions: z.number().int().nonnegative(),
  pageViews: z.number().int().nonnegative(),
  gets: z.number().int().nonnegative(),
  /** Share of all impressions, 0–1. */
  share: z.number().min(0).max(1),
  /** Get taps per product page view, 0–1; null under 30 page views. */
  conversion: z.number().min(0).nullable(),
  /** The language most people there use, e.g. "German"; null when unknown. */
  language: z.string().nullable(),
  /** The App Store locale to add for it, e.g. "de-DE". */
  locale: z.string().nullable(),
  /** Your page has a localization in that language (or none is needed). */
  localized: z.boolean(),
});
export type Market = z.infer<typeof MarketSchema>;

export const AsoMarketsSchema = z.object({
  /** Days the totals cover. */
  days: z.number().int(),
  /** Locales your listing has now; null when they couldn't be read. */
  locales: z.array(z.string()).nullable(),
  /** Biggest first; at most 12. */
  markets: z.array(MarketSchema),
  /** Markets worth translating for, biggest first: real traffic, no page in their language. */
  gaps: z.array(z.string()),
  /** Conversion where your page is in their language, to compare a gap against. */
  localizedConversion: z.number().min(0).nullable(),
  /** Parts that couldn't be read, in words. */
  notes: z.array(z.string()),
});
export type AsoMarkets = z.infer<typeof AsoMarketsSchema>;
