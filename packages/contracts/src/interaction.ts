import { z } from 'zod';

export const AskUserInputSchema = z.object({
  questions: z
    .array(
      z
        .object({
          question: z.string().trim().min(1).max(1000),
          header: z.string().trim().max(40).optional(),
          options: z
            .array(
              z.object({
                label: z.string().trim().min(1).max(120),
                description: z.string().max(400).optional(),
                recommended: z.boolean().optional(),
              }),
            )
            .max(4)
            .default([]),
          multi_select: z.boolean().default(false),
        })
        .superRefine((q, ctx) => {
          if (new Set(q.options.map((o) => o.label)).size !== q.options.length)
            ctx.addIssue({ code: 'custom', message: 'Option labels must be unique' });
          if (q.options.filter((o) => o.recommended).length > 1)
            ctx.addIssue({ code: 'custom', message: 'Recommend at most one option' });
        }),
    )
    .min(1)
    .max(4),
});
export type AskUserInput = z.infer<typeof AskUserInputSchema>;
export const AskUserAnswerSchema = z.object({
  picked: z.array(z.string().max(120)).max(4),
  custom: z.string().trim().max(4000).nullable(),
});
export const AskUserResponseSchema = z.object({
  requestId: z.string().uuid(),
  turnId: z.string().min(1).max(64),
  answers: z.array(AskUserAnswerSchema).max(4),
  cancelled: z.boolean(),
});
export type AskUserResponse = z.infer<typeof AskUserResponseSchema>;
export const AskUserRequestSchema = AskUserInputSchema.extend({
  requestId: z.string().uuid(),
  turnId: z.string().min(1).max(64),
});
export type AskUserRequest = z.infer<typeof AskUserRequestSchema>;
