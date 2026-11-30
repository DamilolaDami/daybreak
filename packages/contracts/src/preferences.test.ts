import { describe, expect, it } from 'vitest';
import { AppSettingsSchema, AppSettingsPatchSchema, DEFAULT_SETTINGS, contract } from './index';
import { isQuietHours, syncIsDue } from './preferences';
const at = (h: number, m = 0) => new Date(2026, 10, 30, h, m);

describe('preferences boundaries', () => {
  it('upgrades old settings and never injects defaults into a patch', () => {
    expect(AppSettingsSchema.parse({ monthlyCapMicros: 20_000_000 })).toEqual(DEFAULT_SETTINGS);
    expect(AppSettingsPatchSchema.parse({})).toEqual({});
    expect(AppSettingsPatchSchema.parse({ quietHoursEnabled: true })).toEqual({
      quietHoursEnabled: true,
    });
    expect(contract['settings.update'].input.parse({ defaultAgent: 'codex' })).toEqual({
      defaultAgent: 'codex',
    });
    expect(AppSettingsPatchSchema.safeParse({ reviewSyncMinutes: 7 }).success).toBe(false);
    expect(AppSettingsPatchSchema.safeParse({ codexModel: '--bad flag' }).success).toBe(false);
    expect(AppSettingsPatchSchema.parse({ claudeModel: ' sonnet ' })).toEqual({
      claudeModel: 'sonnet',
    });
  });
  it('handles overnight quiet hours, boundaries, daytime and all-day ranges in local time', () => {
    const p = { quietHoursEnabled: true, quietHoursStart: 1320, quietHoursEnd: 480 };
    expect(isQuietHours(p, at(22))).toBe(true);
    expect(isQuietHours(p, at(7, 59))).toBe(true);
    expect(isQuietHours(p, at(8))).toBe(false);
    expect(isQuietHours(p, at(21, 59))).toBe(false);
    expect(isQuietHours({ ...p, quietHoursEnabled: false }, at(23))).toBe(false);
    expect(isQuietHours({ ...p, quietHoursStart: 600, quietHoursEnd: 900 }, at(12))).toBe(true);
    expect(isQuietHours({ ...p, quietHoursStart: 480 }, at(12))).toBe(true);
  });
  it('pauses automatic scheduling without affecting manually queued jobs', () => {
    expect(syncIsDue(0, 0, 99_000)).toBe(false);
    expect(syncIsDue(0, 60, 99_000)).toBe(true);
    expect(syncIsDue(1000, 5, 300_999)).toBe(false);
    expect(syncIsDue(1000, 5, 301_000)).toBe(true);
  });
});
