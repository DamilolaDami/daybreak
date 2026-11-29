import { describe, expect, it } from 'vitest';
import {
  addBuildToGroup,
  attachBuild,
  readBetaGroups,
  readBuilds,
  setExportCompliance,
  setWhatToTest,
  submitBetaReview,
} from './builds';
import type { AscHttp } from './subscriptions';

type Call = { method: string; path: string; doc?: unknown };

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

describe('builds and TestFlight', () => {
  it('reads builds with version, TestFlight state, groups and What to Test', async () => {
    const { http } = fake({
      '/v1/builds': {
        data: [
          {
            type: 'builds',
            id: 'b1',
            attributes: {
              version: '118',
              uploadedDate: '2026-11-20T10:00:00Z',
              processingState: 'VALID',
              usesNonExemptEncryption: null,
              expired: false,
            },
            relationships: {
              preReleaseVersion: { data: { type: 'preReleaseVersions', id: 'p1' } },
              buildBetaDetail: { data: { type: 'buildBetaDetails', id: 'd1' } },
              betaGroups: { data: [{ type: 'betaGroups', id: 'g1' }] },
              betaBuildLocalizations: { data: [{ type: 'betaBuildLocalizations', id: 'l1' }] },
              appStoreVersion: { data: null },
            },
          },
        ],
        included: [
          { type: 'preReleaseVersions', id: 'p1', attributes: { version: '2.0.0' } },
          {
            type: 'buildBetaDetails',
            id: 'd1',
            attributes: {
              internalBuildState: 'MISSING_EXPORT_COMPLIANCE',
              externalBuildState: 'MISSING_EXPORT_COMPLIANCE',
            },
          },
          {
            type: 'betaBuildLocalizations',
            id: 'l1',
            attributes: { locale: 'en-US', whatsNew: 'Try the scanner' },
          },
        ],
      },
    });
    expect(await readBuilds(http, 'app1')).toEqual([
      expect.objectContaining({
        id: 'b1',
        buildNumber: '118',
        version: '2.0.0',
        processingState: 'VALID',
        usesNonExemptEncryption: null,
        internalState: 'MISSING_EXPORT_COMPLIANCE',
        betaGroupIds: ['g1'],
        appStoreVersionId: null,
        whatToTest: 'Try the scanner',
      }),
    ]);
  });

  it('reads groups with tester counts, internal first', async () => {
    const { http } = fake({
      '/v1/apps/app1/betaGroups': {
        data: [
          {
            type: 'betaGroups',
            id: 'g2',
            attributes: {
              name: 'Public',
              isInternalGroup: false,
              publicLinkEnabled: true,
              publicLink: 'https://testflight.apple.com/join/abc',
            },
          },
          { type: 'betaGroups', id: 'g1', attributes: { name: 'Team', isInternalGroup: true } },
        ],
      },
      '/v1/betaGroups/g1/betaTesters': { data: [], meta: { paging: { total: 3 } } },
      '/v1/betaGroups/g2/betaTesters': { data: [], meta: { paging: { total: 120 } } },
    });
    expect(await readBetaGroups(http, 'app1')).toEqual([
      {
        id: 'g1',
        name: 'Team',
        internal: true,
        hasAccessToAllBuilds: false,
        publicLink: null,
        testers: 3,
      },
      {
        id: 'g2',
        name: 'Public',
        internal: false,
        hasAccessToAllBuilds: false,
        publicLink: 'https://testflight.apple.com/join/abc',
        testers: 120,
      },
    ]);
  });

  it('attaches a build only when the version still has the expected one', async () => {
    const empty = fake({ '/v1/appStoreVersions/v1/build': { data: null } });
    expect(
      await attachBuild(empty.http, {
        versionId: 'v1',
        buildId: 'b2',
        expectedCurrentBuildId: null,
      }),
    ).toEqual({ changed: true });
    expect(empty.writes()).toEqual([
      {
        method: 'PATCH',
        path: '/v1/appStoreVersions/v1/relationships/build',
        doc: { data: { type: 'builds', id: 'b2' } },
      },
    ]);

    const done = fake({ '/v1/appStoreVersions/v1/build': { data: { type: 'builds', id: 'b2' } } });
    expect(
      await attachBuild(done.http, {
        versionId: 'v1',
        buildId: 'b2',
        expectedCurrentBuildId: null,
      }),
    ).toEqual({ changed: false });

    const moved = fake({ '/v1/appStoreVersions/v1/build': { data: { type: 'builds', id: 'b9' } } });
    await expect(
      attachBuild(moved.http, { versionId: 'v1', buildId: 'b2', expectedCurrentBuildId: null }),
    ).rejects.toThrow(/different build was attached/);
    expect(moved.writes()).toEqual([]);
  });

  it('answers export compliance once, adds groups, writes What to Test, submits beta review — all idempotent', async () => {
    const fresh = {
      data: {
        type: 'builds',
        id: 'b1',
        attributes: { usesNonExemptEncryption: null },
        relationships: { betaGroups: { data: [] }, betaAppReviewSubmission: { data: null } },
      },
    };
    const a = fake({
      '/v1/builds/b1': fresh,
      '/v1/builds/b1/betaBuildLocalizations': { data: [] },
    });
    await setExportCompliance(a.http, { buildId: 'b1', usesNonExemptEncryption: false });
    await addBuildToGroup(a.http, { groupId: 'g1', buildId: 'b1' });
    await setWhatToTest(a.http, {
      buildId: 'b1',
      locale: 'en-US',
      before: null,
      after: 'Try the scanner',
    });
    await submitBetaReview(a.http, { buildId: 'b1' });
    expect(a.writes().map((w) => `${w.method} ${w.path}`)).toEqual([
      'PATCH /v1/builds/b1',
      'POST /v1/betaGroups/g1/relationships/builds',
      'POST /v1/betaBuildLocalizations',
      'POST /v1/betaAppReviewSubmissions',
    ]);

    const applied = {
      data: {
        type: 'builds',
        id: 'b1',
        attributes: { usesNonExemptEncryption: false },
        relationships: {
          betaGroups: { data: [{ type: 'betaGroups', id: 'g1' }] },
          betaAppReviewSubmission: { data: { id: 's1' } },
        },
      },
    };
    const b = fake({
      '/v1/builds/b1': applied,
      '/v1/builds/b1/betaBuildLocalizations': {
        data: [
          {
            type: 'betaBuildLocalizations',
            id: 'l1',
            attributes: { locale: 'en-US', whatsNew: 'Try the scanner' },
          },
        ],
      },
    });
    await setExportCompliance(b.http, { buildId: 'b1', usesNonExemptEncryption: false });
    await addBuildToGroup(b.http, { groupId: 'g1', buildId: 'b1' });
    await setWhatToTest(b.http, {
      buildId: 'b1',
      locale: 'en-US',
      before: null,
      after: 'Try the scanner',
    });
    await submitBetaReview(b.http, { buildId: 'b1' });
    expect(b.writes()).toEqual([]);

    await expect(
      setWhatToTest(b.http, { buildId: 'b1', locale: 'en-US', before: 'Old', after: 'New' }),
    ).rejects.toThrow(/changed in App Store Connect/);
  });
});
