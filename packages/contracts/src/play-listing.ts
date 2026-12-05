import { z } from 'zod';

/** A Google Play listing as the agent and plans see it. */
export const PlayListingSchema = z.object({
  language: z.string(),
  title: z.string(),
  shortDescription: z.string(),
  fullDescription: z.string(),
});
export type PlayListing = z.infer<typeof PlayListingSchema>;

/** Proposed edits to one language's listing; leave a field out to keep it. */
export const PlayListingChangesSchema = z.object({
  language: z.string().min(2).max(10).describe('Play language code, e.g. en-US or de-DE'),
  title: z.string().trim().min(1).max(30).optional().describe('App name, max 30 characters'),
  shortDescription: z.string().trim().min(1).max(80).optional().describe('Max 80 characters'),
  fullDescription: z.string().trim().min(1).max(4000).optional().describe('Max 4000 characters'),
});
export type PlayListingChanges = z.infer<typeof PlayListingChangesSchema>;
