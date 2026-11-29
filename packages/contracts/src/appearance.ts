import { z } from 'zod';

export const BackgroundSchema = z.enum([
  'glass',
  'plain',
  'first-light',
  'blue-hour',
  'mist-coast',
  'lunar-dunes',
]);
export type Background = z.infer<typeof BackgroundSchema>;
export const AppearanceSchema = z.object({
  background: BackgroundSchema,
  agentBackground: z.enum(['glass', 'plain']).default('plain'),
  intensity: z.number().int().min(0).max(100),
  glassOpacity: z.number().int().min(72).max(100),
  blur: z.number().int().min(0).max(48),
  accentHue: z.number().int().min(0).max(360),
});
export type Appearance = z.infer<typeof AppearanceSchema>;
export const DEFAULT_APPEARANCE: Appearance = {
  background: 'glass',
  agentBackground: 'plain',
  intensity: 65,
  glassOpacity: 80,
  blur: 28,
  accentHue: 65,
};

export const StoredAppearanceSchema = z.object({
  version: z.literal(2),
  appearance: AppearanceSchema,
});
