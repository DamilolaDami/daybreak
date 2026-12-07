import { describe, expect, it } from 'vitest';
import { lintLocalizations, subscriptionReadiness } from './release-lint';
import type { AscHttp } from './subscriptions';

const loc = (type: string, id: string, attributes: Record<string, unknown>) => ({
  type,
  id,
  attributes,
});
const full = {
  description: 'A calm habit tracker.',
  keywords: 'habits,streaks',
  supportUrl: 'https://x.dev/help',
  whatsNew: 'Widgets',
};

describe('lintLocalizations', () => {
  it('flags text over Apple’s limits in any language, counting characters not bytes', () => {
    const checks = lintLocalizations({
      versionLocs: [
        loc('appStoreVersionLocalizations', 'v1', { locale: 'en-US', ...full }),
        loc('appStoreVersionLocalizations', 'v2', {
          locale: 'de-DE',
          ...full,
          keywords: 'x'.repeat(101),
        }),
      ],
      infoLocs: [
        loc('appInfoLocalizations', 'i1', {
          locale: 'en-US',
          name: 'Tally',
          subtitle: 'é'.repeat(30),
        }),
        loc('appInfoLocalizations', 'i2', {
          locale: 'de-DE',
          name: 'Tally: Gewohnheiten und Ziele!' + '!',
        }),
      ],
      isUpdate: true,
      primaryLocale: 'en-US',
    });
    expect(checks.find((c) => c.id === 'textLimits')).toMatchObject({
      status: 'missing',
      detail: 'Over Apple’s limit: de-DE keywords 101/100; de-DE name 31/30.',
    });
    expect(checks.find((c) => c.id === 'languages')?.status).toBe('ok');
  });

  it('lists empty required fields in the other languages only', () => {
    const checks = lintLocalizations({
      versionLocs: [
        loc('appStoreVersionLocalizations', 'v1', { locale: 'en-US' }),
        loc('appStoreVersionLocalizations', 'v2', { locale: 'fr-FR', ...full, whatsNew: ' ' }),
      ],
      infoLocs: [],
      isUpdate: true,
      primaryLocale: 'en-US',
    });
    expect(checks.find((c) => c.id === 'languages')).toMatchObject({
      status: 'missing',
      detail: 'Empty: fr-FR: What’s New.',
    });
  });

  it('has no languages check for a single-language app', () => {
    const checks = lintLocalizations({
      versionLocs: [loc('appStoreVersionLocalizations', 'v1', { locale: 'en-US', ...full })],
      infoLocs: [],
      isUpdate: false,
      primaryLocale: 'en-US',
    });
    expect(checks.map((c) => c.id)).toEqual(['textLimits']);
  });
});

describe('subscriptionReadiness', () => {
  const http = (subs: { id: string; name: string; state: string }[]): AscHttp =>
    ({
      get: async () => ({
        data: [
          {
            type: 'subscriptionGroups',
            id: 'g1',
            relationships: {
              subscriptions: { data: subs.map((s) => ({ type: 'subscriptions', id: s.id })) },
            },
          },
        ],
        included: subs.map((s) => loc('subscriptions', s.id, { name: s.name, state: s.state })),
      }),
    }) as unknown as AscHttp; // the check only reads

  it('blocks on subscriptions missing metadata', async () => {
    const c = await subscriptionReadiness(
      http([
        { id: 's1', name: 'Pro monthly', state: 'MISSING_METADATA' },
        { id: 's2', name: 'Pro yearly', state: 'READY_TO_SUBMIT' },
      ]),
      'app1',
    );
    expect(c).toMatchObject({ status: 'missing', fix: 'agent' });
    expect(c?.detail).toContain('Pro monthly');
  });

  it('is null for an app without subscriptions', async () => {
    expect(await subscriptionReadiness(http([]), 'app1')).toBeNull();
  });
});
