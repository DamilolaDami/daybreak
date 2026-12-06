import { describe, expect, it } from 'vitest';
import {
  ensureSubscriptionLocalization,
  ensureVersionLocalization,
  readLocalizations,
} from './localizations';
import type { AscHttp } from './subscriptions';

const loc = (id: string, attributes: Record<string, string>) => ({ type: 'x', id, attributes });

function fake(routes: Record<string, unknown>) {
  const writes: { method: string; path: string; doc: unknown }[] = [];
  const http: AscHttp = {
    get: async (u) => {
      const path = new URL(u).pathname;
      return routes[path] ?? { data: [] };
    },
    getOrNull: async () => null,
    post: async (path, doc) => (writes.push({ method: 'POST', path, doc }), { data: null }),
    patch: async (path, doc) => (writes.push({ method: 'PATCH', path, doc }), { data: null }),
  };
  return { http, writes };
}

describe('localizations', () => {
  it('reads every locale of the prepared version and editable app info', async () => {
    const { http } = fake({
      '/v1/apps/1/appStoreVersions': {
        data: [
          {
            type: 'appStoreVersions',
            id: 'live',
            attributes: { appStoreState: 'READY_FOR_SALE', versionString: '1.0' },
          },
          {
            type: 'appStoreVersions',
            id: 'v2',
            attributes: { appStoreState: 'PREPARE_FOR_SUBMISSION', versionString: '2.0' },
          },
        ],
      },
      '/v1/appStoreVersions/v2/appStoreVersionLocalizations': {
        data: [loc('l1', { locale: 'en-US', description: 'Hi', whatsNew: 'Fixes' })],
      },
      '/v1/apps/1/appInfos': {
        data: [
          {
            type: 'appInfos',
            id: 'i1',
            attributes: { state: 'PREPARE_FOR_SUBMISSION' },
            relationships: {
              appInfoLocalizations: { data: [{ type: 'appInfoLocalizations', id: 'a1' }] },
            },
          },
        ],
        included: [
          {
            type: 'appInfoLocalizations',
            id: 'a1',
            attributes: { locale: 'en-US', name: 'Tally' },
          },
        ],
      },
    });
    const r = await readLocalizations(http, '1');
    expect(r.version).toMatchObject({ id: 'v2', versionString: '2.0' });
    expect(r.version?.locales[0]).toMatchObject({
      locale: 'en-US',
      whatsNew: 'Fixes',
      keywords: null,
    });
    expect(r.info?.locales).toEqual([{ id: 'a1', locale: 'en-US', name: 'Tally', subtitle: null }]);
    expect(r.subscriptions).toEqual([]);
  });

  it('creates a missing locale', async () => {
    const { http, writes } = fake({});
    const r = await ensureVersionLocalization(http, {
      versionId: 'v2',
      locale: 'de-DE',
      after: { whatsNew: 'Fehlerbehebungen' },
      before: { whatsNew: null },
    });
    expect(r).toEqual({ changed: true, created: true });
    expect(writes[0]).toMatchObject({
      method: 'POST',
      path: '/v1/appStoreVersionLocalizations',
      doc: {
        data: {
          attributes: { locale: 'de-DE', whatsNew: 'Fehlerbehebungen' },
          relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: 'v2' } } },
        },
      },
    });
  });

  it('patches only the fields that differ, and skips what already matches', async () => {
    const { http, writes } = fake({
      '/v1/subscriptions/s1/subscriptionLocalizations': {
        data: [loc('sl', { locale: 'fr-FR', name: 'Pro', description: 'Tout' })],
      },
    });
    const r = await ensureSubscriptionLocalization(http, {
      subscriptionId: 's1',
      locale: 'fr-FR',
      after: { name: 'Pro mensuel', description: 'Tout' },
      before: { name: 'Pro', description: 'Tout' },
    });
    expect(r).toEqual({ changed: true, created: false });
    expect(writes).toEqual([
      {
        method: 'PATCH',
        path: '/v1/subscriptionLocalizations/sl',
        doc: {
          data: {
            type: 'subscriptionLocalizations',
            id: 'sl',
            attributes: { name: 'Pro mensuel' },
          },
        },
      },
    ]);
  });

  it('leaves text alone when someone changed it after the plan was drafted', async () => {
    const { http, writes } = fake({
      '/v1/appStoreVersions/v2/appStoreVersionLocalizations': {
        data: [loc('l', { locale: 'ja', whatsNew: 'edited by hand' })],
      },
    });
    await expect(
      ensureVersionLocalization(http, {
        versionId: 'v2',
        locale: 'ja',
        after: { whatsNew: '修正' },
        before: { whatsNew: 'old' },
      }),
    ).rejects.toMatchObject({ code: 'STORE_REJECTED' });
    expect(writes).toEqual([]);
  });
});
