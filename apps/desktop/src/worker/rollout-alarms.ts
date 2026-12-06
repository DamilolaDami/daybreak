import { z } from 'zod';
import type { SettingsRepo } from '@daybreak/db';

const KEY = 'rollout.alarms';
const Keys = z.array(z.string().max(300)).max(200);

/**
 * Remember which releases already raised a rollout alarm, so a bad release
 * drafts one pause plan and one notification, not one every poll.
 */
export function claimRolloutAlarm(settings: SettingsRepo, raw: unknown): { first: boolean } {
  const { key } = z.object({ key: z.string().min(1).max(300) }).parse(raw);
  const seen = settings.get(KEY, Keys) ?? [];
  if (seen.includes(key)) return { first: false };
  settings.set(KEY, [...seen, key].slice(-200));
  return { first: true };
}
