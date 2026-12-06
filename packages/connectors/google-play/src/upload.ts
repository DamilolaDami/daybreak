import { createHash } from 'node:crypto';
import { z } from 'zod';
import { appError } from '@daybreak/core';
import { edits, openEdit, discardEdit } from './tracks';
import type { PlayHttp } from './subscriptions';

const UPLOAD_BASE = 'https://androidpublisher.googleapis.com/upload/androidpublisher/v3';
const Bundles = z.object({
  bundles: z.array(z.object({ versionCode: z.number(), sha256: z.string().optional() })).optional(),
});
const Uploaded = z.object({ versionCode: z.number() });

export interface PlayUploadHttp extends PlayHttp {
  accessToken(): Promise<string>;
}

/**
 * Upload an Android App Bundle and release it to the internal testing track,
 * in one edit. An "ensure": a bundle Google already has (same SHA-256) is
 * reused, so retrying after a dropped connection never uploads it twice.
 */
export async function uploadBundleToInternal(
  http: PlayUploadHttp,
  pkg: string,
  aab: Uint8Array,
  opts: { notes?: string; fetch?: typeof fetch } = {},
): Promise<{ versionCode: number; reused: boolean }> {
  const doFetch = opts.fetch ?? fetch;
  const sha256 = createHash('sha256').update(aab).digest('hex');
  const editId = await openEdit(http, pkg);
  let committed = false;
  try {
    const listed = Bundles.safeParse(await http.get(`${edits(pkg)}/${editId}/bundles`, pkg));
    const known = listed.success
      ? listed.data.bundles?.find((b) => b.sha256?.toLowerCase() === sha256)
      : undefined;
    let versionCode = known?.versionCode;
    if (versionCode === undefined) {
      let res: Response;
      try {
        res = await doFetch(
          `${UPLOAD_BASE}/applications/${encodeURIComponent(pkg)}/edits/${editId}/bundles?uploadType=media`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${await http.accessToken()}`,
              'content-type': 'application/octet-stream',
            },
            body: aab,
            signal: AbortSignal.timeout(20 * 60_000),
          },
        );
      } catch {
        throw appError('UNAVAILABLE', 'The upload to Google Play didn’t finish. Try again.', true);
      }
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          (body as { error?: { message?: string } } | null)?.error?.message ??
          `Google Play returned ${res.status}.`;
        throw appError(
          res.status === 401 || res.status === 403 ? 'FORBIDDEN' : 'STORE_REJECTED',
          res.status === 403
            ? 'The Play service account can’t upload builds. Give it “Release to testing tracks” in Play Console.'
            : `Google Play didn’t accept the bundle: ${msg.slice(0, 300)}`,
        );
      }
      const up = Uploaded.safeParse(body);
      if (!up.success) throw appError('STORE_REJECTED', 'Google Play sent an unexpected response.');
      versionCode = up.data.versionCode;
    }
    const put = await http.writeJson('PUT', `${edits(pkg)}/${editId}/tracks/internal`, pkg, {
      track: 'internal',
      releases: [
        {
          versionCodes: [String(versionCode)],
          status: 'completed',
          ...(opts.notes ? { releaseNotes: [{ language: 'en-US', text: opts.notes }] } : {}),
        },
      ],
    });
    if (!put.ok)
      throw appError('STORE_REJECTED', 'Google Play wouldn’t update the internal track.');
    const commit = await http.writeJson('POST', `${edits(pkg)}/${editId}:commit`, pkg, {});
    if (!commit.ok) throw appError('STORE_REJECTED', 'Google Play couldn’t save the release.');
    committed = true;
    return { versionCode, reused: known !== undefined };
  } finally {
    if (!committed) await discardEdit(http, pkg, editId);
  }
}
