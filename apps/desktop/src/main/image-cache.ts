import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { net, protocol } from 'electron';

/**
 * `daybreak-img://cache/?u=<https url>`: App Store icons and screenshots,
 * fetched once by the main process and served from disk afterwards. Only
 * Apple's CDN is allowed, so this can't be used to reach anything else.
 */
export const IMAGE_SCHEME = 'daybreak-img';
const ALLOWED_HOST = /(^|\.)mzstatic\.com$/;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_AGE_MS = 30 * 24 * 60 * 60_000;

export function isAllowedImageUrl(u: string): boolean {
  try {
    const url = new URL(u);
    return (
      url.protocol === 'https:' && ALLOWED_HOST.test(url.hostname) && !url.username && !url.password
    );
  } catch {
    return false;
  }
}

/** Content type from the first bytes, so a cached file needs no sidecar. */
export function sniffImageType(b: Buffer): string | null {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.subarray(0, 4).toString('latin1') === 'RIFF' &&
    b.subarray(8, 12).toString('latin1') === 'WEBP'
  )
    return 'image/webp';
  return null;
}

export function serveImageCache(dir: string, stagedDir?: string) {
  void mkdir(dir, { recursive: true }).then(() => prune(dir));
  const inflight = new Map<string, Promise<Buffer | null>>();

  protocol.handle(IMAGE_SCHEME, async (req) => {
    const url = new URL(req.url);
    // Screenshots the user picked, by SHA-256 (see services/screenshots.ts).
    if (url.host === 'staged') {
      const id = url.pathname.slice(1);
      if (!stagedDir || !/^[0-9a-f]{64}$/.test(id))
        return new Response('Forbidden', { status: 403 });
      const staged = await readFile(join(stagedDir, id)).catch(() => null);
      const kind = staged ? sniffImageType(staged) : null;
      if (!staged || !kind) return new Response('Not found', { status: 404 });
      return new Response(new Uint8Array(staged), { headers: { 'content-type': kind } });
    }
    const u = url.searchParams.get('u') ?? '';
    if (!isAllowedImageUrl(u)) return new Response('Forbidden', { status: 403 });
    const file = join(dir, createHash('sha256').update(u).digest('hex'));

    let body: Buffer | null = await readFile(file).catch(() => null);
    if (!body) {
      // One download per URL, however many <img> ask at once.
      let p = inflight.get(file);
      if (!p) {
        p = download(u, file).finally(() => inflight.delete(file));
        inflight.set(file, p);
      }
      body = await p;
    }
    const type = body ? sniffImageType(body) : null;
    if (!body || !type) return new Response('Not found', { status: 404 });
    return new Response(new Uint8Array(body), {
      headers: { 'content-type': type, 'cache-control': 'max-age=31536000, immutable' },
    });
  });
}

async function download(u: string, file: string): Promise<Buffer | null> {
  try {
    const res = await net.fetch(u, { redirect: 'error' });
    if (!res.ok) return null;
    const body = Buffer.from(await res.arrayBuffer());
    if (body.length > MAX_BYTES || !sniffImageType(body)) return null;
    const tmp = `${file}.tmp`;
    await writeFile(tmp, body);
    await rename(tmp, file);
    return body;
  } catch {
    return null;
  }
}

/** Drop cached images nobody has needed for a month. */
async function prune(dir: string) {
  const now = Date.now();
  for (const name of await readdir(dir).catch(() => [])) {
    const f = join(dir, name);
    const s = await stat(f).catch(() => null);
    if (s && now - s.atimeMs > MAX_AGE_MS) await unlink(f).catch(() => undefined);
  }
}
