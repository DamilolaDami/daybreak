import { describe, expect, it } from 'vitest';
import { saveAppEvent } from './app-events';
import { saveCustomProductPage } from './custom-product-pages';
import { applyPageTestTreatment, setPageTestStarted } from './experiments';
import type { AscHttp } from './subscriptions';

type Route = unknown | (() => unknown);
function fake(routes: Record<string, Route> = {}) {
  const posts: { path: string; doc: unknown }[] = [];
  const patches: { path: string; doc: unknown }[] = [];
  const http: AscHttp = {
    get: async (u) => {
      const r = routes[new URL(u).pathname];
      return (typeof r === 'function' ? (r as () => unknown)() : r) ?? { data: [] };
    },
    getOrNull: async () => null,
    post: async (path, doc) => {
      posts.push({ path, doc });
      return { data: { type: 'x', id: `new-${posts.length}` } };
    },
    patch: async (path, doc) => {
      patches.push({ path, doc });
      return { data: null };
    },
  };
  return { http, posts, patches };
}

const event = {
  referenceName: 'Spring challenge',
  badge: 'CHALLENGE',
  purpose: 'KEEP_ACTIVE_USERS_INFORMED',
  priority: 'NORMAL',
  purchaseRequirement: 'NO_COST_ASSOCIATED',
  primaryLocale: 'en-US',
  schedule: {
    territories: ['USA'],
    publishStart: '2027-03-01T00:00:00Z',
    eventStart: '2027-03-08T00:00:00Z',
    eventEnd: '2027-03-15T00:00:00Z',
  },
  localizations: [
    { locale: 'en-US', name: 'Spring', shortDescription: 'Run daily', longDescription: 'A week.' },
    { locale: 'fr-FR', name: 'Printemps', shortDescription: 'Courez', longDescription: 'Semaine' },
  ],
};
const existingEvent = (state: string) => ({
  '/v1/apps/app/appEvents': {
    data: [
      {
        type: 'appEvents',
        id: 'ev1',
        attributes: { referenceName: 'Spring challenge', eventState: state },
        relationships: { localizations: { data: [{ type: 'appEventLocalizations', id: 'l1' }] } },
      },
    ],
    included: [{ type: 'appEventLocalizations', id: 'l1', attributes: { locale: 'en-US' } }],
  },
});

describe('in-app events', () => {
  it('creates a draft event and its text in each locale', async () => {
    const { http, posts } = fake();
    await expect(saveAppEvent(http, 'app', event)).resolves.toEqual({
      eventId: 'new-1',
      created: true,
      locales: 2,
    });
    expect(posts[0]).toMatchObject({
      path: '/v1/appEvents',
      doc: {
        data: {
          type: 'appEvents',
          attributes: { referenceName: 'Spring challenge', territorySchedules: [event.schedule] },
          relationships: { app: { data: { type: 'apps', id: 'app' } } },
        },
      },
    });
    expect(posts.slice(1).map((p) => p.path)).toEqual([
      '/v1/appEventLocalizations',
      '/v1/appEventLocalizations',
    ]);
    expect(posts[2]).toMatchObject({
      doc: {
        data: {
          attributes: { locale: 'fr-FR', name: 'Printemps' },
          relationships: { appEvent: { data: { type: 'appEvents', id: 'new-1' } } },
        },
      },
    });
  });

  it('updates an existing draft by name instead of making a second one', async () => {
    const { http, posts, patches } = fake(existingEvent('DRAFT'));
    await expect(saveAppEvent(http, 'app', event)).resolves.toMatchObject({
      eventId: 'ev1',
      created: false,
    });
    expect(patches.map((p) => p.path)).toEqual([
      '/v1/appEvents/ev1',
      '/v1/appEventLocalizations/l1',
    ]);
    expect(posts.map((p) => p.path)).toEqual(['/v1/appEventLocalizations']);
  });

  it('refuses to change an event that is published', async () => {
    const { http, patches } = fake(existingEvent('PUBLISHED'));
    await expect(saveAppEvent(http, 'app', event)).rejects.toThrow('published');
    expect(patches).toEqual([]);
  });
});

const live = {
  '/v1/apps/app/appStoreVersions': {
    data: [
      { type: 'appStoreVersions', id: 'v-live', attributes: { appStoreState: 'READY_FOR_SALE' } },
    ],
  },
};
const pagesWith = (state: string) => ({
  '/v1/apps/app/appCustomProductPages': {
    data: [
      {
        type: 'appCustomProductPages',
        id: 'p1',
        attributes: { name: 'Runners', visible: false },
        relationships: {
          appCustomProductPageVersions: {
            data: [
              { type: 'appCustomProductPageVersions', id: 'pv1' },
              { type: 'appCustomProductPageVersions', id: 'pv2' },
            ],
          },
        },
      },
    ],
    included: [
      {
        type: 'appCustomProductPageVersions',
        id: 'pv1',
        attributes: { version: '1', state: 'APPROVED' },
      },
      { type: 'appCustomProductPageVersions', id: 'pv2', attributes: { version: '2', state } },
    ],
  },
  '/v1/appCustomProductPageVersions/pv2/appCustomProductPageLocalizations': {
    data: [
      {
        type: 'appCustomProductPageLocalizations',
        id: 'pl1',
        attributes: { locale: 'en-US', promotionalText: 'Old' },
      },
    ],
  },
});

describe('custom product pages', () => {
  it('creates a page from the live version, then sets its text', async () => {
    let created = false;
    const after = pagesWith('PREPARE_FOR_SUBMISSION');
    const { http, posts, patches } = fake({
      ...live,
      ...after,
      '/v1/apps/app/appCustomProductPages': () =>
        created
          ? {
              ...after['/v1/apps/app/appCustomProductPages'],
              data: [{ ...after['/v1/apps/app/appCustomProductPages'].data[0], id: 'new-1' }],
            }
          : { data: [] },
    });
    const orig = http.post;
    http.post = async (path, doc) => {
      created = true;
      return orig(path, doc);
    };
    await expect(
      saveCustomProductPage(http, 'app', {
        name: 'Runners',
        localizations: [{ locale: 'en-US', promotionalText: 'Built for runners' }],
      }),
    ).resolves.toEqual({ pageId: 'new-1', created: true, locales: 1 });
    expect(posts[0]).toEqual({
      path: '/v1/appCustomProductPages',
      doc: {
        data: {
          type: 'appCustomProductPages',
          attributes: { name: 'Runners' },
          relationships: {
            app: { data: { type: 'apps', id: 'app' } },
            appStoreVersionTemplate: { data: { type: 'appStoreVersions', id: 'v-live' } },
          },
        },
      },
    });
    expect(patches).toEqual([
      {
        path: '/v1/appCustomProductPageLocalizations/pl1',
        doc: {
          data: {
            type: 'appCustomProductPageLocalizations',
            id: 'pl1',
            attributes: { promotionalText: 'Built for runners' },
          },
        },
      },
    ]);
  });

  it('shows an existing page and adds a locale to its newest version', async () => {
    const { http, posts, patches } = fake(pagesWith('PREPARE_FOR_SUBMISSION'));
    await saveCustomProductPage(http, 'app', {
      pageId: 'p1',
      name: 'Runners',
      visible: true,
      localizations: [
        { locale: 'en-US', promotionalText: 'Old' },
        { locale: 'de-DE', promotionalText: 'Für Läufer' },
      ],
    });
    expect(patches).toEqual([
      {
        path: '/v1/appCustomProductPages/p1',
        doc: { data: { type: 'appCustomProductPages', id: 'p1', attributes: { visible: true } } },
      },
    ]);
    expect(posts).toEqual([
      {
        path: '/v1/appCustomProductPageLocalizations',
        doc: {
          data: {
            type: 'appCustomProductPageLocalizations',
            attributes: { locale: 'de-DE', promotionalText: 'Für Läufer' },
            relationships: {
              appCustomProductPageVersion: {
                data: { type: 'appCustomProductPageVersions', id: 'pv2' },
              },
            },
          },
        },
      },
    ]);
  });

  it('won’t change text on a page version that is in review', async () => {
    const { http } = fake(pagesWith('WAITING_FOR_REVIEW'));
    await expect(
      saveCustomProductPage(http, 'app', {
        pageId: 'p1',
        name: 'Runners',
        localizations: [{ locale: 'en-US', promotionalText: 'New' }],
      }),
    ).rejects.toThrow('no version being prepared');
  });
});

const tests = (startDate: string | null, state = 'APPROVED') => ({
  '/v1/apps/app/appStoreVersionExperimentsV2': {
    data: [
      {
        type: 'appStoreVersionExperiments',
        id: 't1',
        attributes: { name: 'Icons', state, startDate },
        relationships: {
          appStoreVersionExperimentTreatments: {
            data: [{ type: 'appStoreVersionExperimentTreatments', id: 'tr1' }],
          },
        },
      },
    ],
    included: [
      { type: 'appStoreVersionExperimentTreatments', id: 'tr1', attributes: { name: 'Blue' } },
    ],
  },
});

describe('product page tests', () => {
  it('starts a test that isn’t running and skips one that is', async () => {
    const idle = fake(tests(null, 'ACCEPTED'));
    await expect(
      setPageTestStarted(idle.http, 'app', { testId: 't1', started: true }),
    ).resolves.toEqual({ testId: 't1', changed: true });
    expect(idle.patches[0]).toEqual({
      path: '/v2/appStoreVersionExperiments/t1',
      doc: {
        data: { type: 'appStoreVersionExperiments', id: 't1', attributes: { started: true } },
      },
    });
    const busy = fake(tests('2027-01-01T00:00:00Z'));
    await expect(
      setPageTestStarted(busy.http, 'app', { testId: 't1', started: true }),
    ).resolves.toEqual({ testId: 't1', changed: false });
    expect(busy.patches).toEqual([]);
  });

  it('applies a treatment of the test to the live version', async () => {
    const { http, posts } = fake({ ...tests('2027-01-01T00:00:00Z'), ...live });
    await expect(
      applyPageTestTreatment(http, 'app', { testId: 't1', treatmentId: 'tr1' }),
    ).resolves.toEqual({ promotionId: 'new-1', versionId: 'v-live' });
    expect(posts[0]).toEqual({
      path: '/v1/appStoreVersionPromotions',
      doc: {
        data: {
          type: 'appStoreVersionPromotions',
          relationships: {
            appStoreVersion: { data: { type: 'appStoreVersions', id: 'v-live' } },
            appStoreVersionExperimentTreatment: {
              data: { type: 'appStoreVersionExperimentTreatments', id: 'tr1' },
            },
          },
        },
      },
    });
    await expect(
      applyPageTestTreatment(http, 'app', { testId: 't1', treatmentId: 'other' }),
    ).rejects.toThrow('isn’t part of');
  });
});
