import { describe, expect, it } from 'vitest';
import { AppStoreStepSchema, type AppStoreSettings } from '@daybreak/contracts';
import {
  AGE_RATING_STEP,
  APP_INFO_STEP,
  buildAppStoreSettingsPlan,
} from './app-store-settings-plan';

const current: AppStoreSettings = {
  infoId: 'info',
  state: 'PREPARE_FOR_SUBMISSION',
  editable: true,
  primaryCategory: 'UTILITIES',
  secondaryCategory: null,
  categories: [
    { id: 'UTILITIES', name: 'Utilities' },
    { id: 'PRODUCTIVITY', name: 'Productivity' },
  ],
  ageRating: null,
  declarationId: 'age',
  answers: { advertising: null, gambling: false },
};
const make = (changes: Parameters<typeof buildAppStoreSettingsPlan>[0]['changes'], c = current) =>
  buildAppStoreSettingsPlan({ appId: 'app', appName: 'Example', current: c, changes });

describe('App Store information plans', () => {
  it('drafts category and questionnaire diffs without inventing missing answers', () => {
    const plan = make({
      categories: { primaryCategory: 'PRODUCTIVITY', secondaryCategory: 'UTILITIES' },
      answers: { advertising: false, gambling: false },
    });
    expect(plan.status).toBe('draft');
    expect(plan.steps.map((s) => s.kind)).toEqual([APP_INFO_STEP, AGE_RATING_STEP]);
    const step = AppStoreStepSchema.parse(plan.steps[1]?.input);
    expect(step.before.answers).toEqual({ advertising: null });
    expect(step.after.answers).toEqual({ advertising: false });
    expect(plan.steps[1]?.detail).toContain('Not answered → No');
  });
  it('refuses locked information, unavailable categories, duplicate categories and empty plans', () => {
    expect(() =>
      make({ answers: { advertising: false } }, { ...current, editable: false }),
    ).toThrow('new version');
    expect(() =>
      make({ categories: { primaryCategory: 'MADE_UP', secondaryCategory: null } }),
    ).toThrow('available category');
    expect(() =>
      make({ categories: { primaryCategory: 'UTILITIES', secondaryCategory: 'UTILITIES' } }),
    ).toThrow();
    expect(() => make({ answers: { gambling: false } })).toThrow('Nothing to change');
    expect(() =>
      make({ answers: { advertising: false } }, { ...current, declarationId: null }),
    ).toThrow('declaration');
  });
});
