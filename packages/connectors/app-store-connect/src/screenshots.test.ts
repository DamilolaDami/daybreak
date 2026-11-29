import { describe, expect, it } from 'vitest';
import { deleteScreenshot, md5Hex, orderScreenshots, uploadScreenshot } from './screenshots';
import type { AscHttp } from './subscriptions';

const BYTES = new Uint8Array([1, 2, 3, 4, 5, 6]);
const MD5 = md5Hex(BYTES);

function fake(shots: { id: string; checksum?: string; state?: string }[], hasSet = true) {
  const calls: { method: string; path: string; doc?: unknown }[] = [];
  let created = hasSet;
  const http: AscHttp = {
    get: async () => ({
      data: created
        ? [
            {
              type: 'appScreenshotSets',
              id: 'set1',
              attributes: { screenshotDisplayType: 'APP_IPHONE_67' },
              relationships: {
                appScreenshots: { data: shots.map((s) => ({ type: 'appScreenshots', id: s.id })) },
              },
            },
          ]
        : [],
      included: shots.map((s) => ({
        type: 'appScreenshots',
        id: s.id,
        attributes: {
          fileName: `${s.id}.png`,
          sourceFileChecksum: s.checksum ?? null,
          assetDeliveryState: { state: s.state ?? 'COMPLETE' },
        },
      })),
    }),
    getOrNull: async () => null,
    post: async (path, doc) => {
      calls.push({ method: 'POST', path, doc });
      if (path === '/v1/appScreenshotSets') created = true;
      return path === '/v1/appScreenshots'
        ? {
            data: {
              type: 'appScreenshots',
              id: 'new1',
              attributes: {
                uploadOperations: [
                  {
                    method: 'PUT',
                    url: 'https://upload.example/1',
                    offset: 0,
                    length: 4,
                    requestHeaders: [{ name: 'Content-Type', value: 'image/png' }],
                  },
                  {
                    method: 'PUT',
                    url: 'https://upload.example/2',
                    offset: 4,
                    length: 2,
                    requestHeaders: [],
                  },
                ],
              },
            },
          }
        : { data: null };
    },
    patch: async (path, doc) => (calls.push({ method: 'PATCH', path, doc }), { data: null }),
    delete: async (path) => (
      calls.push({ method: 'DELETE', path }),
      { notFound: path.endsWith('gone') }
    ),
  };
  return { http, calls };
}

const input = { localizationId: 'L1', displayType: 'APP_IPHONE_67', fileName: 'one.png', md5: MD5 };

describe('screenshots', () => {
  it('creates the set if needed, uploads in chunks without credentials, then commits', async () => {
    const { http, calls } = fake([], false);
    const puts: { url: string; size: number; headers: unknown }[] = [];
    const up = (async (url: string, init: RequestInit) => {
      puts.push({ url, size: (init.body as Uint8Array).byteLength, headers: init.headers });
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;
    expect(await uploadScreenshot(http, input, BYTES, up)).toEqual({
      changed: true,
      screenshotId: 'new1',
    });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /v1/appScreenshotSets',
      'POST /v1/appScreenshots',
      'PATCH /v1/appScreenshots/new1',
    ]);
    expect(puts.map((p) => p.size)).toEqual([4, 2]);
    expect(JSON.stringify(puts[0]?.headers)).not.toContain('Authorization');
    expect(calls[2]?.doc).toMatchObject({
      data: { attributes: { uploaded: true, sourceFileChecksum: MD5 } },
    });
  });

  it('skips a file that is already in the set, and refuses one that changed', async () => {
    const { http, calls } = fake([{ id: 's1', checksum: MD5 }]);
    expect(await uploadScreenshot(http, input, BYTES)).toEqual({
      changed: false,
      screenshotId: 's1',
    });
    expect(calls).toEqual([]);
    await expect(
      uploadScreenshot(http, { ...input, md5: 'x'.repeat(32) }, BYTES),
    ).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
  });

  it('orders by id and by checksum, keeping anything added since at the end', async () => {
    const { http, calls } = fake([
      { id: 'a' },
      { id: 'b' },
      { id: 'n', checksum: MD5 },
      { id: 'later' },
    ]);
    await orderScreenshots(http, { ...input, order: [{ md5: MD5 }, { id: 'b' }, { id: 'a' }] });
    expect(calls[0]).toMatchObject({
      method: 'PATCH',
      path: '/v1/appScreenshotSets/set1/relationships/appScreenshots',
      doc: { data: ['n', 'b', 'a', 'later'].map((id) => ({ type: 'appScreenshots', id })) },
    });
    const same = fake([{ id: 'a' }, { id: 'b' }]);
    expect(
      await orderScreenshots(same.http, { ...input, order: [{ id: 'a' }, { id: 'b' }] }),
    ).toEqual({ changed: false });
  });

  it('treats an already deleted screenshot as done', async () => {
    const { http } = fake([]);
    expect(await deleteScreenshot(http, { screenshotId: 's1' })).toEqual({ changed: true });
    expect(await deleteScreenshot(http, { screenshotId: 'gone' })).toEqual({ changed: false });
  });
});
