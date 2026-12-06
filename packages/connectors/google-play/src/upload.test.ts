import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { uploadBundleToInternal, type PlayUploadHttp } from './upload';

const PKG = 'com.example.app';
const AAB = new Uint8Array([1, 2, 3, 4]);
const SHA = createHash('sha256').update(AAB).digest('hex');

function fake(existing: { versionCode: number; sha256: string }[] = []) {
  const log: string[] = [];
  const http: PlayUploadHttp = {
    accessToken: async () => 'tok',
    async get(u) {
      log.push(`GET ${new URL(u).pathname.replace(/^.*\/edits/, '/edits')}`);
      return { bundles: existing };
    },
    async writeJson(method, u, _pkg, body) {
      const path = new URL(u).pathname.replace(/^.*\/edits/, '/edits');
      log.push(`${method} ${path}${method === 'PUT' ? ` ${JSON.stringify(body)}` : ''}`);
      return { ok: true, body: path === '/edits' ? { id: 'e1' } : {} };
    },
  };
  const uploads: string[] = [];
  const doFetch = (async (u: string | URL | Request, init?: RequestInit) => {
    uploads.push(`${init?.method} ${String(u).replace(/^.*\/upload\//, '/upload/')}`);
    return new Response(JSON.stringify({ versionCode: 57, sha256: SHA }), { status: 200 });
  }) as typeof fetch;
  return { http, log, uploads, doFetch };
}

describe('uploadBundleToInternal', () => {
  it('uploads the bundle and releases it to the internal track in one edit', async () => {
    const f = fake();
    await expect(
      uploadBundleToInternal(f.http, PKG, AAB, { notes: 'Dark mode', fetch: f.doFetch }),
    ).resolves.toEqual({ versionCode: 57, reused: false });
    expect(f.uploads).toEqual([
      'POST /upload/androidpublisher/v3/applications/com.example.app/edits/e1/bundles?uploadType=media',
    ]);
    expect(f.log).toEqual([
      'POST /edits',
      'GET /edits/e1/bundles',
      'PUT /edits/e1/tracks/internal {"track":"internal","releases":[{"versionCodes":["57"],"status":"completed","releaseNotes":[{"language":"en-US","text":"Dark mode"}]}]}',
      'POST /edits/e1:commit',
    ]);
  });

  it('reuses a bundle Google already has instead of uploading it again', async () => {
    const f = fake([{ versionCode: 57, sha256: SHA }]);
    await expect(uploadBundleToInternal(f.http, PKG, AAB, { fetch: f.doFetch })).resolves.toEqual({
      versionCode: 57,
      reused: true,
    });
    expect(f.uploads).toEqual([]);
  });

  it('discards the edit when Google refuses the upload', async () => {
    const f = fake();
    const refuse = (async () =>
      new Response(
        JSON.stringify({ error: { message: 'Version code 57 has already been used.' } }),
        {
          status: 400,
        },
      )) as typeof fetch;
    await expect(uploadBundleToInternal(f.http, PKG, AAB, { fetch: refuse })).rejects.toMatchObject(
      {
        code: 'STORE_REJECTED',
        message: expect.stringContaining('already been used'),
      },
    );
    expect(f.log.at(-1)).toBe('DELETE /edits/e1');
  });
});
