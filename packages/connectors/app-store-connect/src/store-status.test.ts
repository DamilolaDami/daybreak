import { describe, expect, it } from 'vitest';
import { readStoreStatus } from './store-status';
import type { AscHttp } from './subscriptions';

describe('store status read', () => {
  it('reads build processing and version review states with sparse fields', async () => {
    const urls: string[] = [];
    const http = {
      get: async (u: string) => {
        urls.push(u);
        const path = new URL(u).pathname;
        if (path === '/v1/builds')
          return {
            data: [
              {
                type: 'builds',
                id: 'b118',
                attributes: {
                  version: '118',
                  processingState: 'PROCESSING',
                  uploadedDate: '2026-11-28T10:00:00Z',
                },
                relationships: {
                  preReleaseVersion: { data: { type: 'preReleaseVersions', id: 'p1' } },
                },
              },
            ],
            included: [{ type: 'preReleaseVersions', id: 'p1', attributes: { version: '2.1.0' } }],
          };
        if (path === '/v1/apps/123/appStoreVersions')
          return {
            data: [
              {
                type: 'appStoreVersions',
                id: 'v1',
                attributes: { versionString: '2.1.0', appStoreState: 'IN_REVIEW' },
              },
            ],
          };
        throw new Error(`unexpected GET ${path}`);
      },
    } as unknown as AscHttp;

    expect(await readStoreStatus(http, '123')).toEqual({
      builds: [
        {
          id: 'b118',
          version: '2.1.0',
          buildNumber: '118',
          processingState: 'PROCESSING',
          uploadedAt: Date.parse('2026-11-28T10:00:00Z'),
        },
      ],
      versions: [{ id: 'v1', versionString: '2.1.0', state: 'IN_REVIEW' }],
    });
    expect(urls.every((u) => u.includes('fields%5B') || u.includes('fields['))).toBe(true);
  });

  it('rejects a response that is not JSON:API', async () => {
    const http = { get: async () => ({ nope: true }) } as unknown as AscHttp;
    await expect(readStoreStatus(http, '123')).rejects.toMatchObject({ code: 'STORE_REJECTED' });
  });
});
