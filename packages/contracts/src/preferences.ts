import { z } from 'zod';

export const QuietHoursSchema = z.object({
  quietHoursEnabled: z.boolean().default(false),
  quietHoursStart: z
    .number()
    .int()
    .min(0)
    .max(1439)
    .default(22 * 60),
  quietHoursEnd: z
    .number()
    .int()
    .min(0)
    .max(1439)
    .default(8 * 60),
});
export type QuietHours = z.infer<typeof QuietHoursSchema>;

/** Local wall-clock hours, including overnight ranges. Equal times mute the whole day. */
export function isQuietHours(p: Partial<QuietHours>, now = new Date()): boolean {
  if (!p.quietHoursEnabled) return false;
  const minute = now.getHours() * 60 + now.getMinutes();
  const start = p.quietHoursStart ?? 1320;
  const end = p.quietHoursEnd ?? 480;
  return (
    start === end ||
    (start < end ? minute >= start && minute < end : minute >= start || minute < end)
  );
}

const IntervalMinutes = z.union([
  z.literal(0),
  z.literal(5),
  z.literal(15),
  z.literal(30),
  z.literal(60),
  z.literal(180),
  z.literal(360),
]);
export const AgentModelSchema = z
  .string()
  .trim()
  .max(120)
  .refine(
    (v) => v === '' || /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/.test(v),
    'Use a model ID or alias, without spaces',
  );
export const PreferencesSchema = QuietHoursSchema.extend({
  launchAtLogin: z.boolean().default(false),
  closeBehavior: z.enum(['background', 'minimize', 'quit']).default('background'),
  reviewSyncMinutes: IntervalMinutes.default(60),
  storeSyncMinutes: IntervalMinutes.default(5),
  crashSyncMinutes: IntervalMinutes.default(30),
  reportSyncMinutes: z
    .union([z.literal(0), z.literal(360), z.literal(720), z.literal(1440)])
    .default(360),
  defaultAgent: z.enum(['claude', 'codex']).default('claude'),
  claudeModel: AgentModelSchema.default(''),
  codexModel: AgentModelSchema.default(''),
});
export const PreferencesPatchSchema = z.object({
  quietHoursEnabled: PreferencesSchema.shape.quietHoursEnabled.removeDefault().optional(),
  quietHoursStart: PreferencesSchema.shape.quietHoursStart.removeDefault().optional(),
  quietHoursEnd: PreferencesSchema.shape.quietHoursEnd.removeDefault().optional(),
  launchAtLogin: PreferencesSchema.shape.launchAtLogin.removeDefault().optional(),
  closeBehavior: PreferencesSchema.shape.closeBehavior.removeDefault().optional(),
  reviewSyncMinutes: PreferencesSchema.shape.reviewSyncMinutes.removeDefault().optional(),
  storeSyncMinutes: PreferencesSchema.shape.storeSyncMinutes.removeDefault().optional(),
  crashSyncMinutes: PreferencesSchema.shape.crashSyncMinutes.removeDefault().optional(),
  reportSyncMinutes: PreferencesSchema.shape.reportSyncMinutes.removeDefault().optional(),
  defaultAgent: PreferencesSchema.shape.defaultAgent.removeDefault().optional(),
  claudeModel: PreferencesSchema.shape.claudeModel.removeDefault().optional(),
  codexModel: PreferencesSchema.shape.codexModel.removeDefault().optional(),
});
export const DEFAULT_PREFERENCES = PreferencesSchema.parse({});
export const syncIsDue = (last: number, minutes: number, now: number) =>
  minutes > 0 && (last === 0 || now - last >= minutes * 60_000);
