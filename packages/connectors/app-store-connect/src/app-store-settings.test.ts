import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { readAppStoreSettings, updateAppStoreSettings } from './app-store-settings';
import type { AscHttp } from './subscriptions';

const BASE = 'https://api.appstoreconnect.apple.com';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
const client: AscHttp = {
  get: async (url) => (await fetch(url)).json(),
  getOrNull: async (url) => {
    const r = await fetch(url);
    return r.status === 404 ? null : r.json();
  },
  patch: async (path, doc) =>
    (
      await fetch(`${BASE}${path}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(doc),
      })
    ).json(),
  post: async () => {
    throw new Error('Unexpected create');
  },
};
function fixture() {
  let primary = 'UTILITIES';
  let secondary: string | null = null;
  let advertising: boolean | null = null;
  let state = 'PREPARE_FOR_SUBMISSION';
  const patches: unknown[] = [];
  const info = () => ({
    type: 'appInfos',
    id: 'info',
    attributes: { state, appStoreAgeRating: null },
    relationships: {
      primaryCategory: { data: { id: primary } },
      secondaryCategory: { data: secondary ? { id: secondary } : null },
    },
  });
  server.use(
    http.get(`${BASE}/v1/apps/app/appInfos`, () => HttpResponse.json({ data: [info()] })),
    http.get(`${BASE}/v1/appCategories`, ({ request }) => {
      const page = new URL(request.url).searchParams.get('cursor');
      return HttpResponse.json({
        data: [{ id: page ? 'PRODUCTIVITY' : 'UTILITIES' }],
        links: { next: page ? null : `${BASE}/v1/appCategories?cursor=two` },
      });
    }),
    http.get(`${BASE}/v1/appInfos/info/ageRatingDeclaration`, () =>
      HttpResponse.json({
        data: {
          id: 'age',
          attributes: {
            advertising,
            gambling: false,
            contests: 'INFREQUENT_OR_MILD',
            ageRatingOverride: 'NONE',
          },
        },
      }),
    ),
    http.patch(`${BASE}/v1/appInfos/info`, async ({ request }) => {
      const body: unknown = await request.json();
      patches.push(body);
      primary = 'PRODUCTIVITY';
      secondary = 'UTILITIES';
      return HttpResponse.json({ data: info() });
    }),
    http.patch(`${BASE}/v1/ageRatingDeclarations/age`, async ({ request }) => {
      patches.push(await request.json());
      advertising = false;
      return HttpResponse.json({ data: { id: 'age', attributes: { advertising } } });
    }),
  );
  return {
    patches,
    changeCategory: () => {
      primary = 'PRODUCTIVITY';
    },
    lock: () => {
      state = 'IN_REVIEW';
    },
  };
}
const categoryStep = {
  infoId: 'info',
  declarationId: 'age',
  before: { categories: { primaryCategory: 'UTILITIES', secondaryCategory: null } },
  after: { categories: { primaryCategory: 'PRODUCTIVITY', secondaryCategory: 'UTILITIES' } },
};
const ageStep = {
  infoId: 'info',
  declarationId: 'age',
  before: { answers: { advertising: null } },
  after: { answers: { advertising: false } },
};

describe('App Store settings API fixtures', () => {
  it('paginates categories, preserves unknown answers and normalizes old frequencies', async () => {
    fixture();
    const value = await readAppStoreSettings(client, 'app');
    expect(value.categories).toHaveLength(2);
    expect(value.answers).toEqual({ advertising: null, gambling: false, contests: 'INFREQUENT' });
    expect(value.editable).toBe(true);
  });
  it('writes only proposed categories and safely retries an already-applied step', async () => {
    const f = fixture();
    expect(await updateAppStoreSettings(client, 'app', categoryStep)).toEqual({ changed: true });
    expect(await updateAppStoreSettings(client, 'app', categoryStep)).toEqual({ changed: false });
    expect(f.patches).toHaveLength(1);
  });
  it('writes only changed answers and retries without overwriting unrelated answers', async () => {
    const f = fixture();
    await updateAppStoreSettings(client, 'app', ageStep);
    expect(f.patches).toEqual([
      { data: { type: 'ageRatingDeclarations', id: 'age', attributes: { advertising: false } } },
    ]);
    expect(await updateAppStoreSettings(client, 'app', ageStep)).toEqual({ changed: false });
  });
  it('rejects stale category approvals and locked information before writing', async () => {
    const f = fixture();
    f.changeCategory();
    await expect(updateAppStoreSettings(client, 'app', categoryStep)).rejects.toThrow(
      'Categories changed',
    );
    f.lock();
    await expect(updateAppStoreSettings(client, 'app', ageStep)).rejects.toThrow('no longer');
    expect(f.patches).toEqual([]);
  });
  it('rejects unknown answers before writing', async () => {
    const f = fixture();
    await expect(
      updateAppStoreSettings(client, 'app', { ...ageStep, after: { answers: { madeUp: true } } }),
    ).rejects.toThrow();
    expect(f.patches).toEqual([]);
  });
});
