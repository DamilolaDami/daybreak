import { z } from 'zod';

export const ReviewCategorySchema = z.enum(['bug', 'request', 'praise', 'spam', 'other']);
export const ReviewAnalysisSchema = z.object({
  category: ReviewCategorySchema,
  sentiment: z.enum(['positive', 'neutral', 'negative']),
  language: z.string().trim().min(1).max(80),
  translatedTitle: z.string().max(4000).nullable(),
  translatedBody: z.string().max(20000).nullable(),
});
export type ReviewAnalysis = z.infer<typeof ReviewAnalysisSchema>;
export const ReviewPreferencesSchema = z.object({
  engine: z.enum(['claude', 'codex']).default('codex'),
  language: z.string().trim().min(1).max(80).default('English'),
  tone: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .default(
      'Warm, concise and helpful. Acknowledge the specific feedback. Do not promise dates, refunds or features.',
    ),
  automatic: z.boolean().default(true),
});
export type ReviewPreferences = z.infer<typeof ReviewPreferencesSchema>;
export const DEFAULT_REVIEW_PREFERENCES = ReviewPreferencesSchema.parse({});
export const ReplyDraftSchema = z.object({ body: z.string().trim().min(1).max(5970) });
export const ReviewWorkSchema = z.object({
  sourceKey: z.string(),
  analysis: ReviewAnalysisSchema.nullable(),
  draft: z
    .object({ body: z.string(), version: z.number().int(), model: z.string().nullable() })
    .nullable(),
  plan: z
    .object({
      id: z.string().uuid(),
      status: z.enum([
        'draft',
        'approved',
        'running',
        'succeeded',
        'partial',
        'failed',
        'discarded',
      ]),
    })
    .nullable(),
});
export type ReviewWork = z.infer<typeof ReviewWorkSchema>;
export const ReviewProcessingSchema = z.object({
  running: z.boolean(),
  processed: z.number().int().nonnegative(),
  error: z.string().nullable(),
});
