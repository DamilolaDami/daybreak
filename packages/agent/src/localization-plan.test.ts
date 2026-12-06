import { describe, expect, it } from 'vitest';
import type { AppLocalizations } from '@daybreak/contracts';
import { buildLocalizationPlan, LOCALIZATION_STEP } from './localization-plan';

const state: AppLocalizations = {
  version: {
    id: 'v2',
    versionString: '2.0',
    state: 'PREPARE_FOR_SUBMISSION',
    locales: [
      {
        id: 'l1',
        locale: 'en-US',
        description: 'A budget app',
        keywords: 'budget',
        promotionalText: null,
        whatsNew: 'Fixes',
      },
      {
        id: 'l2',
        locale: 'de-DE',
        description: 'Eine App',
        keywords: null,
        promotionalText: null,
        whatsNew: 'Alt',
      },
    ],
  },
  info: {
    id: 'i1',
    state: 'PREPARE_FOR_SUBMISSION',
    locales: [{ id: 'a1', locale: 'en-US', name: 'Tally', subtitle: null }],
  },
  subscriptions: [{ id: 's1', productId: 'pro.monthly', name: 'Pro', locales: [] }],
};
const base = { appId: 'app', appName: 'Tally', state };

describe('buildLocalizationPlan', () => {
  it('adds new locales, updates only changed fields, and groups by locale', () => {
    const plan = buildLocalizationPlan({
      ...base,
      locales: [
        { locale: 'de-DE', version: { description: 'Eine App', whatsNew: 'Fehlerbehebungen' } },
        {
          locale: 'fr-FR',
          version: { whatsNew: 'Corrections' },
          info: { name: 'Tally', subtitle: 'Budget simple' },
          subscriptions: [{ productId: 'pro.monthly', name: 'Pro mensuel' }],
        },
      ],
    });
    expect(plan.kind).toBe('localization');
    expect(plan.title).toBe('Translate Tally into 2 languages');
    expect(plan.steps.map((s) => [s.kind, s.group, s.change])).toEqual([
      [LOCALIZATION_STEP.version, 'de-DE', 'update'],
      [LOCALIZATION_STEP.version, 'fr-FR', 'create'],
      [LOCALIZATION_STEP.info, 'fr-FR', 'create'],
      [LOCALIZATION_STEP.subscription, 'fr-FR', 'create'],
    ]);
    expect(plan.steps[0]?.input).toEqual({
      versionId: 'v2',
      locale: 'de-DE',
      after: { whatsNew: 'Fehlerbehebungen' },
      before: { whatsNew: 'Alt' },
    });
    expect(plan.steps[0]?.title).toBe('Update the de-DE What’s New');
  });

  it('refuses listing text when no version is being prepared', () => {
    expect(() =>
      buildLocalizationPlan({
        ...base,
        state: { ...state, version: null },
        locales: [{ locale: 'ja', version: { whatsNew: '修正' } }],
      }),
    ).toThrow(/version being prepared/);
  });

  it('needs a name for a new app info locale, and a known subscription', () => {
    expect(() =>
      buildLocalizationPlan({ ...base, locales: [{ locale: 'ja', info: { subtitle: '家計簿' } }] }),
    ).toThrow(/needs a name/);
    expect(() =>
      buildLocalizationPlan({
        ...base,
        locales: [{ locale: 'ja', subscriptions: [{ productId: 'nope', name: 'プロ' }] }],
      }),
    ).toThrow(/No subscription/);
  });

  it('says so when nothing would change', () => {
    expect(() =>
      buildLocalizationPlan({
        ...base,
        locales: [{ locale: 'en-US', version: { whatsNew: 'Fixes' } }],
      }),
    ).toThrow(/Nothing to change/);
  });
});
