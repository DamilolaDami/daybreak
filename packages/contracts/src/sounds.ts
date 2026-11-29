import { z } from 'zod';

export const SoundSchema = z.enum(['off', 'soft-chime', 'bright-chime', 'question']);
export type Sound = z.infer<typeof SoundSchema>;
export const SoundPreferencesSchema = z.object({
  agentFinishedSound: SoundSchema.default('soft-chime'),
  agentQuestionSound: SoundSchema.default('question'),
  soundVolume: z.number().int().min(0).max(100).default(50),
});
export type SoundPreferences = z.infer<typeof SoundPreferencesSchema>;

export const SoundPreferencesPatchSchema = z.object({
  agentFinishedSound: SoundSchema.optional(),
  agentQuestionSound: SoundSchema.optional(),
  soundVolume: z.number().int().min(0).max(100).optional(),
});
