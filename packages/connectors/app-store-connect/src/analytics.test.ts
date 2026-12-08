import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  downloadSegment,
  enableAnalytics,
  engagementInstances,
  summarizeEngagement,
  summarizeTerritories,
} from './analytics';
import type { AscHttp } from './subscriptions';

const TSV = [
  'Date\tApp Name\tApp Apple Identifier\tEvent\tPage Type\tSource Type\tEngagement Type\tDevice\tPlatform Version\tTerritory\tCounts\tUnique Counts',
  '2026-11-20\tEatWise\t123\tImpression\tNo page\tApp Store search\t\tiPhone\tiOS 18\tUS\t900\t700',
  '2026-11-20\tEatWise\t123\tImpression\tNo page\tApp Store browse\t\tiPhone\tiOS 18\tUS\t100\t90',
  '2026-11-20\tEatWise\t123\tPage view\tProduct page\tApp Store search\t\tiPhone\tiOS 18\tUS\t80\t70',
  '2026-11-20\tEatWise\t123\tPage view\tApp privacy\tApp Store search\t\tiPhone\tiOS 18\tUS\t5\t5',
  '2026-11-20\tEatWise\t123\tTap\tProduct page\tApp Store search\tGet\tiPhone\tiOS 18\tUS\t12\t12',
  '2026-11-20\tOther\t999\tImpression\tNo page\tApp Store search\t\tiPhone\tiOS 18\tUS\t5000\t1',
].join('\n');

describe('App Store analytics reports', () => {
  it('sums impressions, product page views and Get taps per day and source', () => {
    expect(summarizeEngagement(TSV, '123')).toEqual([
      { date: '2026-11-20', source: 'App Store browse', impressions: 100, pageViews: 0, gets: 0 },
      { date: '2026-11-20', source: 'App Store search', impressions: 900, pageViews: 80, gets: 12 },
    ]);
  });

  it('sums the same counts per day and territory, and skips files without one', () => {
    const de = TSV.split('\n')
      .slice(1, 3)
      .map((l) => l.replace('\tUS\t', '\tDE\t'));
    expect(summarizeTerritories([TSV, ...de].join('\n'), '123')).toEqual([
      { date: '2026-11-20', territory: 'DE', impressions: 1000, pageViews: 0, gets: 0 },
      { date: '2026-11-20', territory: 'US', impressions: 1000, pageViews: 80, gets: 12 },
    ]);
    expect(
      summarizeTerritories('Date\tEvent\tSource Type\tCounts\n2026-11-20\tImpression\tx\t5'),
    ).toEqual([]);
  });

  it('reads a comma-separated file with quoted fields and columns in another order', () => {
    const csv = [
      'Event,Counts,Source Type,Date,Page Type',
      'Impression,10,"App Store search",2026-11-21,No page',
      '"Page view",4,"Web referrer",2026-11-21,"Product page"',
    ].join('\r\n');
    expect(summarizeEngagement(csv)).toEqual([
      { date: '2026-11-21', source: 'App Store search', impressions: 10, pageViews: 0, gets: 0 },
      { date: '2026-11-21', source: 'Web referrer', impressions: 0, pageViews: 4, gets: 0 },
    ]);
  });

  it('refuses a file without the columns it needs', () => {
    expect(() => summarizeEngagement('Foo\tBar\n1\t2')).toThrow(/columns/);
  });

  it('downloads a gzipped segment without credentials and checks its MD5', async () => {
    const gz = gzipSync(Buffer.from(TSV));
    const md5 = createHash('md5').update(gz).digest('hex');
    const seen: RequestInit[] = [];
    const fake = (async (_u: string, init: RequestInit) => {
      seen.push(init);
      return new Response(gz);
    }) as unknown as typeof fetch;
    expect(await downloadSegment('https://s3.example/0.csv.gz', md5, fake)).toBe(TSV);
    expect(JSON.stringify(seen[0]?.headers ?? {})).not.toContain('Authorization');
    await expect(
      downloadSegment('https://s3.example/0.csv.gz', 'f'.repeat(32), fake),
    ).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
  });

  it('turns analytics on once, and does nothing when it already is', async () => {
    const posts: unknown[] = [];
    const http = (existing: unknown[]) =>
      ({
        get: async () => ({ data: existing }),
        getOrNull: async () => null,
        post: async (_p: string, doc: unknown) => (posts.push(doc), { data: null }),
        patch: async () => ({ data: null }),
      }) as AscHttp;
    expect(await enableAnalytics(http([]), { ascAppId: '123' })).toEqual({ changed: true });
    expect(posts[0]).toMatchObject({
      data: {
        type: 'analyticsReportRequests',
        attributes: { accessType: 'ONGOING' },
        relationships: { app: { data: { type: 'apps', id: '123' } } },
      },
    });
    const on = [
      { type: 'analyticsReportRequests', id: 'r1', attributes: { stoppedDueToInactivity: false } },
    ];
    expect(await enableAnalytics(http(on), { ascAppId: '123' })).toEqual({ changed: false });
    expect(posts).toHaveLength(1);
  });

  it('prefers the Standard engagement report and lists daily instances newest first', async () => {
    const http = {
      get: async (u: string) => {
        const path = new URL(u).pathname;
        if (path.endsWith('/reports'))
          return {
            data: [
              {
                type: 'analyticsReports',
                id: 'det',
                attributes: { name: 'App Store Discovery and Engagement Detailed' },
              },
              {
                type: 'analyticsReports',
                id: 'std',
                attributes: { name: 'App Store Discovery and Engagement Standard' },
              },
            ],
          };
        if (path === '/v1/analyticsReports/std/instances')
          return {
            data: [
              {
                type: 'analyticsReportInstances',
                id: 'i1',
                attributes: { processingDate: '2026-11-20' },
              },
              {
                type: 'analyticsReportInstances',
                id: 'i2',
                attributes: { processingDate: '2026-11-21' },
              },
            ],
          };
        throw new Error(`unexpected ${path}`);
      },
    } as unknown as AscHttp;
    expect(await engagementInstances(http, 'req')).toEqual([
      { id: 'i2', processingDate: '2026-11-21' },
      { id: 'i1', processingDate: '2026-11-20' },
    ]);
  });
});
