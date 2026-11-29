import { z } from 'zod';

export const ReleaseVersionSchema = z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
export const ReleaseNotesSchema = z
  .array(
    z.object({
      version: ReleaseVersionSchema,
      publishedAt: z.number().int().nonnegative(),
      title: z.string().min(1).max(120),
      summary: z.string().min(1).max(500),
      highlights: z
        .array(
          z.object({
            title: z.string().min(1).max(100),
            description: z.string().min(1).max(600),
            icon: z.enum(['search', 'apps', 'agent', 'sunrise']),
            action: z
              .object({
                label: z.string().min(1).max(60),
                destination: z.enum(['aso', 'apps', 'appearance']),
              })
              .optional(),
          }),
        )
        .min(1)
        .max(12),
      fixes: z.array(z.string().min(1).max(300)).max(20),
    }),
  )
  .max(50)
  .superRefine((releases, context) => {
    if (new Set(releases.map((release) => release.version)).size !== releases.length)
      context.addIssue({ code: 'custom', message: 'Release versions must be unique' });
  });
export type ReleaseNote = z.infer<typeof ReleaseNotesSchema>[number];
export const ReadReleasesSchema = z.array(ReleaseVersionSchema).max(50);
