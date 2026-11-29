import { expect, it } from 'vitest';
import { AppSettingsSchema, AppSettingsPatchSchema, DEFAULT_SETTINGS } from './entities';

it('defaults sound preferences on old settings without resetting unrelated partial updates', () => {
  expect(AppSettingsSchema.parse({ monthlyCapMicros: 20_000_000 })).toEqual(DEFAULT_SETTINGS);
  expect(AppSettingsPatchSchema.parse({ notifyReviews: false })).toEqual({ notifyReviews: false });
  expect(AppSettingsPatchSchema.parse({ agentQuestionSound: 'off' })).toEqual({
    agentQuestionSound: 'off',
  });
  expect(AppSettingsPatchSchema.safeParse({ soundVolume: 101 }).success).toBe(false);
  expect(
    AppSettingsPatchSchema.safeParse({ agentFinishedSound: 'https://example.com/sound.wav' })
      .success,
  ).toBe(false);
});
