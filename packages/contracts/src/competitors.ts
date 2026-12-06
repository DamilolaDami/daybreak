import { z } from 'zod';

/** What Daybreak last saw of a competitor's public App Store listing. */
export const CompetitorSnapshotSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string().nullable(),
  rating: z.number().nullable(),
  ratings: z.number().int().nonnegative(),
  price: z.string().nullable(),
  /** A short hash of the description, to notice a rewrite without keeping the text. */
  descriptionHash: z.string(),
  screenshots: z.number().int().nonnegative(),
  seenAt: z.number().int(),
});
export type CompetitorSnapshot = z.infer<typeof CompetitorSnapshotSchema>;

export const CompetitorChangeSchema = z.object({
  /** Your app whose keywords this competitor ranks for. */
  appId: z.string(),
  competitorId: z.string(),
  competitorName: z.string(),
  kind: z.enum(['version', 'rating', 'price', 'listing', 'name']),
  /** One plain line, e.g. "Budgetly shipped 4.2". */
  title: z.string(),
  /** Release notes or before → after, trimmed. Untrusted store text. */
  detail: z.string(),
  at: z.number().int(),
});
export type CompetitorChange = z.infer<typeof CompetitorChangeSchema>;
