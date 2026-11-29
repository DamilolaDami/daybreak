import { describe, expect, it } from 'vitest';
import {
  ensureReviewDetails,
  ensureVersion,
  setReleaseOptions,
  setVersionText,
  submitForReview,
} from './release';
import { readReadiness } from './release-read';
import { readReleaseState } from './release-state';
import type { AscHttp } from './subscriptions';

type Call = { method: string; path: string; doc?: unknown };

/** Routes by path (queries ignored); a function route can vary by call. */
function fake(routes: Record<string, unknown>) {
  const calls: Call[] = [];
  const route = (u: string) => {
    const p = new URL(u).pathname;
    if (!(p in routes)) throw new Error(`unexpected GET ${p}`);
    return routes[p];
  };
  const http: AscHttp = {
    get: async (u) => (calls.push({ method: 'GET', path: new URL(u).pathname }), route(u)),
    getOrNull: async (u) => (
      calls.push({ method: 'GET', path: new URL(u).pathname }),
      route(u) ?? null
    ),
    post: async (path, doc) => (
      calls.push({ method: 'POST', path, doc }),
      { data: { type: 'x', id: 'new' } }
    ),
    patch: async (path, doc) => (calls.push({ method: 'PATCH', path, doc }), { data: null }),
  };
  return { http, writes: () => calls.filter((c) => c.method !== 'GET') };
}

const version = (
  id: string,
  versionString: string,
  appStoreState: string,
  extra: Record<string, unknown> = {},
) => ({
  type: 'appStoreVersions',
  id,
  attributes: { versionString, appStoreState, ...extra },
});
const VERSIONS = '/v1/apps/app1/appStoreVersions';

describe('release: version to submission', () => {
  it('creates a version only when it does not exist', async () => {
    const a = fake({ [VERSIONS]: { data: [version('v1', '1.0', 'READY_FOR_SALE')] } });
    expect(
      await ensureVersion(a.http, 'app1', { versionString: '1.1', releaseType: 'MANUAL' }),
    ).toEqual({ versionId: 'new', created: true });
    expect(a.writes()[0]).toMatchObject({
      path: '/v1/appStoreVersions',
      doc: {
        data: {
          attributes: { platform: 'IOS', versionString: '1.1', releaseType: 'MANUAL' },
          relationships: { app: { data: { id: 'app1' } } },
        },
      },
    });

    const b = fake({ [VERSIONS]: { data: [version('v2', '1.1', 'PREPARE_FOR_SUBMISSION')] } });
    expect(await ensureVersion(b.http, 'app1', { versionString: '1.1' })).toEqual({
      versionId: 'v2',
      created: false,
    });
    expect(b.writes()).toHaveLength(0);
  });

  it('sets release options and adds a phased release once', async () => {
    const { http, writes } = fake({
      [VERSIONS]: {
        data: [version('v2', '1.1', 'PREPARE_FOR_SUBMISSION', { releaseType: 'AFTER_APPROVAL' })],
      },
      '/v1/appStoreVersions/v2/appStoreVersionPhasedRelease': null,
    });
    await setReleaseOptions(http, 'app1', {
      versionString: '1.1',
      releaseType: 'MANUAL',
      copyright: '2026 Me',
      phased: true,
    });
    expect(writes().map((w) => `${w.method} ${w.path}`)).toEqual([
      'PATCH /v1/appStoreVersions/v2',
      'POST /v1/appStoreVersionPhasedReleases',
    ]);
  });

  it('refuses to edit a version that is in review', async () => {
    const { http, writes } = fake({ [VERSIONS]: { data: [version('v2', '1.1', 'IN_REVIEW')] } });
    await expect(
      setReleaseOptions(http, 'app1', { versionString: '1.1', copyright: 'x' }),
    ).rejects.toThrow(/in review/);
    expect(writes()).toHaveLength(0);
  });

  it('creates the locale for version text, or patches it, and is stale-safe', async () => {
    const routes = {
      [VERSIONS]: { data: [version('v2', '1.1', 'PREPARE_FOR_SUBMISSION')] },
      '/v1/appStoreVersions/v2/appStoreVersionLocalizations': {
        data: [
          {
            type: 'appStoreVersionLocalizations',
            id: 'l1',
            attributes: { locale: 'en-US', whatsNew: 'Old notes' },
          },
        ],
      },
    };
    const a = fake(routes);
    await setVersionText(a.http, 'app1', {
      versionString: '1.1',
      locale: 'en-US',
      field: 'whatsNew',
      before: 'Old notes',
      after: 'New notes',
    });
    expect(a.writes()[0]).toMatchObject({
      method: 'PATCH',
      path: '/v1/appStoreVersionLocalizations/l1',
    });

    // A plan drafted before the version existed has no "before": no stale check.
    const b = fake(routes);
    await setVersionText(b.http, 'app1', {
      versionString: '1.1',
      locale: 'en-US',
      field: 'whatsNew',
      before: null,
      after: 'New notes',
    });
    expect(b.writes()).toHaveLength(1);

    const c = fake(routes);
    await expect(
      setVersionText(c.http, 'app1', {
        versionString: '1.1',
        locale: 'en-US',
        field: 'whatsNew',
        before: 'Something else',
        after: 'New notes',
      }),
    ).rejects.toThrow(/changed/);

    const d = fake(routes);
    await setVersionText(d.http, 'app1', {
      versionString: '1.1',
      locale: 'fr-FR',
      field: 'whatsNew',
      before: null,
      after: 'Nouveautés',
    });
    expect(d.writes()[0]).toMatchObject({
      method: 'POST',
      path: '/v1/appStoreVersionLocalizations',
      doc: { data: { attributes: { locale: 'fr-FR' } } },
    });
  });

  it('only sends App Review fields that differ', async () => {
    const { http, writes } = fake({
      [VERSIONS]: { data: [version('v2', '1.1', 'PREPARE_FOR_SUBMISSION')] },
      '/v1/appStoreVersions/v2/appStoreReviewDetail': {
        data: {
          type: 'appStoreReviewDetails',
          id: 'r1',
          attributes: { contactFirstName: 'Ada', contactEmail: 'a@x.dev' },
        },
      },
    });
    await ensureReviewDetails(http, 'app1', {
      versionString: '1.1',
      details: { contactFirstName: 'Ada', contactEmail: 'ada@x.dev' },
    });
    expect(writes()[0]).toMatchObject({
      method: 'PATCH',
      path: '/v1/appStoreReviewDetails/r1',
      doc: { data: { attributes: { contactEmail: 'ada@x.dev' } } },
    });
    expect(
      (writes()[0]?.doc as { data: { attributes: object } }).data.attributes,
    ).not.toHaveProperty('contactFirstName');
  });

  it('submits: creates a submission, adds the version, then submits it', async () => {
    const { http, writes } = fake({
      [VERSIONS]: { data: [version('v2', '1.1', 'PREPARE_FOR_SUBMISSION')] },
      '/v1/apps/app1/reviewSubmissions': { data: [] },
    });
    expect(await submitForReview(http, 'app1', { versionString: '1.1' })).toEqual({
      changed: true,
      submissionId: 'new',
    });
    expect(writes().map((w) => `${w.method} ${w.path}`)).toEqual([
      'POST /v1/reviewSubmissions',
      'POST /v1/reviewSubmissionItems',
      'PATCH /v1/reviewSubmissions/new',
    ]);
    expect(writes()[2]?.doc).toMatchObject({ data: { attributes: { submitted: true } } });
  });

  it('reuses an open submission that already holds the version', async () => {
    const { http, writes } = fake({
      [VERSIONS]: { data: [version('v2', '1.1', 'PREPARE_FOR_SUBMISSION')] },
      '/v1/apps/app1/reviewSubmissions': {
        data: [
          {
            type: 'reviewSubmissions',
            id: 's1',
            attributes: { state: 'READY_FOR_REVIEW' },
            relationships: {
              appStoreVersionForReview: { data: { type: 'appStoreVersions', id: 'v2' } },
            },
          },
        ],
      },
    });
    await submitForReview(http, 'app1', { versionString: '1.1' });
    expect(writes().map((w) => `${w.method} ${w.path}`)).toEqual([
      'PATCH /v1/reviewSubmissions/s1',
    ]);
  });

  it('reads the state a release plan diffs against', async () => {
    const { http } = fake({
      [VERSIONS]: {
        data: [
          version('v1', '1.0', 'READY_FOR_SALE'),
          version('v2', '1.1', 'PREPARE_FOR_SUBMISSION', { copyright: '2026 Me' }),
        ],
      },
      '/v1/appStoreVersions/v2': {
        data: version('v2', '1.1', 'PREPARE_FOR_SUBMISSION'),
        included: [
          { type: 'builds', id: 'b9', attributes: { version: '42' } },
          {
            type: 'appStoreVersionLocalizations',
            id: 'l1',
            attributes: { locale: 'en-US', description: 'Hello', whatsNew: null },
          },
        ],
      },
    });
    const s = await readReleaseState(http, 'app1', '1.1');
    expect(s.version).toMatchObject({
      id: 'v2',
      editable: true,
      buildId: 'b9',
      copyright: '2026 Me',
      phased: false,
    });
    expect(s.text).toMatchObject({ description: 'Hello', whatsNew: null });
    expect(s.otherOpenVersion).toBeNull();

    const other = await readReleaseState(http, 'app1', '2.0');
    expect(other).toMatchObject({ version: null, otherOpenVersion: '1.1' });
  });

  it('lists what Apple still needs, and who can fix it', async () => {
    const { http } = fake({
      [VERSIONS]: {
        data: [
          version('v1', '1.0', 'READY_FOR_SALE'),
          version('v2', '1.1', 'PREPARE_FOR_SUBMISSION'),
        ],
      },
      '/v1/appStoreVersions/v2': {
        data: version('v2', '1.1', 'PREPARE_FOR_SUBMISSION'),
        included: [
          {
            type: 'appStoreVersionLocalizations',
            id: 'l1',
            attributes: {
              locale: 'en-US',
              description: 'Hello there',
              keywords: 'a,b',
              supportUrl: 'https://x.dev',
            },
          },
        ],
      },
      '/v1/appStoreVersionLocalizations/l1/appScreenshotSets': {
        data: [
          {
            type: 'appScreenshotSets',
            id: 's1',
            attributes: { screenshotDisplayType: 'APP_IPHONE_67' },
            relationships: { appScreenshots: { data: [{ type: 'appScreenshots', id: 'x' }] } },
          },
        ],
      },
      '/v1/apps/app1/appInfos': {
        data: [
          {
            type: 'appInfos',
            id: 'i1',
            attributes: { state: 'PREPARE_FOR_SUBMISSION', appStoreAgeRating: 'FOUR_PLUS' },
            relationships: {
              primaryCategory: { data: { type: 'appCategories', id: 'HEALTH_AND_FITNESS' } },
              appInfoLocalizations: { data: [{ type: 'appInfoLocalizations', id: 'il1' }] },
            },
          },
        ],
        included: [
          {
            type: 'appInfoLocalizations',
            id: 'il1',
            attributes: { locale: 'en-US', privacyPolicyUrl: 'https://x.dev/privacy' },
          },
        ],
      },
    });
    const r = await readReadiness(http, 'app1');
    const byId = Object.fromEntries(r.checks.map((c) => [c.id, c]));
    expect(r.ready).toBe(false);
    expect(byId.build).toMatchObject({ status: 'missing', fix: 'agent' });
    expect(byId.whatsNew).toMatchObject({ status: 'missing', fix: 'agent' });
    expect(byId.reviewContact).toMatchObject({ status: 'missing', fix: 'agent' });
    expect(byId.copyright).toMatchObject({ status: 'missing', fix: 'agent' });
    expect(byId.screenshots?.status).toBe('ok');
    expect(byId.privacy?.status).toBe('ok');
    expect(byId.category?.status).toBe('ok');
    expect(byId.ageRating?.status).toBe('ok');
  });
});
