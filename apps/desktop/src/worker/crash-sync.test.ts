import { describe, expect, it, vi } from 'vitest';
import type { App, AppEvent, CrashIssue } from '@daybreak/contracts';
import type { StoredCredential } from '@daybreak/core';
import type { CrashInput } from '@daybreak/db';
import { crashCredentials, crashList, crashRef, syncCrashes, type CrashDeps } from './crash-sync';

const NOW = Date.parse('2026-11-29T12:00:00Z');
const listIssues = vi.fn();
const firstRelease = vi.fn(async () => '1.9.6');
vi.mock('@daybreak/connector-sentry', () => ({
  createSentryClient: () => ({
    listOrganizations: async () => [{ slug: 'acme', name: 'Acme' }],
    listIssues,
    firstRelease,
  }),
}));

const APP = { id: 'a1', name: 'EatWise' } as App;
const cred = (links: object): StoredCredential => ({
  id: 'k1',
  kind: 'sentry',
  label: 'Sentry · Acme',
  last4: 'abcd',
  detail: '1 project',
  addedAt: 1,
  vendorNumber: null,
  reportsBucket: null,
  secretRef: 'secret:sentry:k1',
  fingerprint: 'sentry.io:acme',
  meta: { baseUrl: 'https://sentry.io', links: JSON.stringify(links) },
});

function setup(
  links: object = { a1: { org: 'acme', id: '42', slug: 'eatwise', name: 'eatwise' } },
) {
  const saved: (CrashIssue & { raw: unknown })[] = [];
  const events: AppEvent[] = [];
  const kv = new Map<string, unknown>();
  const deps: CrashDeps = {
    apps: { list: () => [APP], get: (id) => (id === APP.id ? APP : null) },
    credentials: { get: () => cred(links), list: () => [cred(links)] },
    crashes: {
      replaceForApp: (appId: string, issues: CrashInput[], syncedAt: number) => {
        saved.splice(0);
        for (const i of issues)
          saved.push({ ...i, id: `c-${i.externalId}`, appId, source: 'sentry', syncedAt });
        return issues
          .filter((i) => i.signal !== 'steady')
          .map((i) => ({
            appId,
            issueId: `c-${i.externalId}`,
            title: i.title,
            signal: i.signal as 'spike',
          }));
      },
      unresolved: () => saved,
      get: (id: string) => saved.find((s) => s.id === id) ?? null,
      clearApp: () => undefined,
    } as unknown as CrashDeps['crashes'],
    settings: {
      get: (k: string) => kv.get(k) ?? null,
      set: (k: string, v: unknown) => void kv.set(k, v),
    } as unknown as CrashDeps['settings'],
    secret: async () => ({
      kind: 'sentry',
      secret: 'sntryu_x',
      meta: { baseUrl: 'https://sentry.io' },
    }),
    emit: (e) => void events.push(e),
    now: () => NOW,
  };
  return { deps, saved, events };
}

const issue = (id: string, daily: number[], firstSeen = NOW - 20 * 86_400_000) => ({
  id,
  shortId: `EATWISE-${id}`,
  title: `Crash ${id}`,
  culprit: null,
  permalink: null,
  level: 'fatal',
  status: 'unresolved',
  users: 3,
  firstSeen,
  lastSeen: NOW,
  daily,
});

describe('crash sync', () => {
  it('scores issues, looks up releases and reports new alerts', async () => {
    listIssues.mockResolvedValue([
      issue('1', [2, 3, 2, 2, 3, 2, 2, 40]),
      issue('2', [1, 1, 1, 1, 1, 1, 1, 1]),
      issue('3', [0, 4], NOW - 3_600_000),
    ]);
    const { deps, saved, events } = setup();
    await syncCrashes('k1', deps);
    expect(listIssues).toHaveBeenCalledWith('acme', '42', 50);
    expect(saved.map((s) => [s.externalId, s.signal, s.events24h, s.median7d, s.release])).toEqual([
      ['1', 'spike', 40, 2, '1.9.6'],
      ['2', 'steady', 1, 1, '1.9.6'],
      ['3', 'new', 4, 0, '1.9.6'],
    ]);
    expect(events.at(-1)).toMatchObject({
      type: 'crashes.synced',
      failed: false,
      alerts: [
        { issueId: 'c-1', signal: 'spike' },
        { issueId: 'c-3', signal: 'new' },
      ],
    });
    const list = crashList('a1', deps);
    expect(list.setup).toBe('ready');
    expect(list.issues.map((i) => i.externalId)).toEqual(['1', '3', '2']);
    expect(crashRef({ id: 'c-1' }, deps)).toMatchObject({
      org: 'acme',
      sentryId: '1',
      credentialId: 'k1',
    });
    expect(crashRef({ id: 'c-1' }, deps)?.issue).not.toHaveProperty('raw');
  });

  it('records a readable error and needs a link before syncing', async () => {
    listIssues.mockRejectedValue(new Error('boom'));
    const { deps, events } = setup();
    await syncCrashes('k1', deps);
    expect(events.at(-1)).toMatchObject({ type: 'crashes.synced', failed: true, alerts: [] });
    expect(crashList('a1', deps).lastError).toBeTruthy();
    const unlinked = setup({});
    expect(crashCredentials(unlinked.deps)).toEqual([]);
    expect(crashList('a1', unlinked.deps).setup).toBe('not_linked');
  });
});
