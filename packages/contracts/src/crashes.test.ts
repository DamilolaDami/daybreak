import { expect, it } from 'vitest';
import { contract } from './ipc';
import { SentryBaseUrlSchema, SentryConnectInputSchema } from './crashes';

it('accepts only https Sentry addresses with no path or credentials', () => {
  expect(SentryBaseUrlSchema.parse(undefined)).toBe('https://sentry.io');
  expect(SentryBaseUrlSchema.safeParse('https://de.sentry.io').success).toBe(true);
  for (const bad of [
    'http://sentry.io',
    'https://sentry.io/api/0',
    'https://u:p@sentry.io',
    'nope',
  ])
    expect(SentryBaseUrlSchema.safeParse(bad).success).toBe(false);
  expect(
    SentryConnectInputSchema.safeParse({ token: 'short', baseUrl: 'https://sentry.io' }).success,
  ).toBe(false);
});

it('round-trips a crash list through the IPC contract', () => {
  const list = {
    setup: 'ready',
    project: { org: 'acme', id: '42', slug: 'eatwise', name: 'eatwise' },
    issues: [
      {
        id: 'c1',
        appId: 'a1',
        source: 'sentry',
        externalId: '1001',
        shortId: 'EATWISE-1',
        title: 'EXC_BAD_ACCESS',
        culprit: null,
        level: 'fatal',
        permalink: 'https://acme.sentry.io/issues/1001/',
        firstSeen: 1,
        lastSeen: 2,
        events24h: 40,
        median7d: 2,
        daily: [2, 40],
        users: 3,
        release: '1.9.6',
        status: 'unresolved',
        signal: 'spike',
        syncedAt: 3,
      },
    ],
    lastSyncedAt: 3,
    lastError: null,
  };
  expect(contract['crashes.list'].output.parse(JSON.parse(JSON.stringify(list)))).toEqual(list);
  expect(contract['crashes.list'].output.safeParse({ ...list, setup: 'maybe' }).success).toBe(
    false,
  );
  expect(
    contract['sentry.link'].input.safeParse({ appId: 'not-a-uuid', project: null }).success,
  ).toBe(false);
});
