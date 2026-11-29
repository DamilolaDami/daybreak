import { generateKeyPairSync } from 'node:crypto';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  createPlayReportsReader,
  decodeReport,
  parseInstallsOverview,
  ReportsBucketSchema,
} from './reports';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = {
  clientEmail: 'daybreak@proj.iam.gserviceaccount.com',
  privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  projectId: 'proj',
  tokenUri: 'https://oauth2.googleapis.com/token',
};

const CSV = [
  'Date,Package Name,Daily Device Installs,Daily Device Uninstalls,Daily Device Upgrades,Total User Installs,Daily User Installs,Daily User Uninstalls,Active Device Installs,Install events,Update events,Uninstall events',
  '2026-11-01,com.eats.eatwise,4,1,9,300,3,1,120,5,11,1',
  '2026-11-02,com.eats.eatwise,2,0,4,302,2,0,121,2,6,0',
  '2026-11-02,com.other.app,99,0,0,1,99,0,1,99,0,0',
].join('\n');
/** Play writes UTF-16LE with a BOM. */
const utf16 = (s: string) => {
  const body = Buffer.from(s, 'utf16le');
  return new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xfe]), body]));
};

const BUCKET = 'pubsite_prod_rev_01234567890987654321';
const server = setupServer(
  http.post('https://oauth2.googleapis.com/token', () =>
    HttpResponse.json({ access_token: 'tok', expires_in: 3600 }),
  ),
  http.get(`https://storage.googleapis.com/storage/v1/b/${BUCKET}/o/:name`, ({ params }) => {
    const name = decodeURIComponent(String(params.name));
    if (name === 'stats/installs/installs_com.eats.eatwise_202611_overview.csv')
      return new HttpResponse(utf16(CSV));
    if (name.includes('_202610_')) return new HttpResponse(null, { status: 403 });
    return new HttpResponse(null, { status: 404 });
  }),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('Google Play reports', () => {
  it('takes the URI Play Console copies, or a bucket name', () => {
    expect(ReportsBucketSchema.parse(`gs://${BUCKET}/stats/installs/`)).toBe(BUCKET);
    expect(ReportsBucketSchema.parse(BUCKET)).toBe(BUCKET);
    expect(ReportsBucketSchema.safeParse('my-bucket').success).toBe(false);
  });

  it('decodes UTF-16 and keeps only the requested package', () => {
    const days = parseInstallsOverview(decodeReport(utf16(CSV)), 'com.eats.eatwise');
    expect(days).toEqual([
      {
        date: '2026-11-01',
        userInstalls: 3,
        userUninstalls: 1,
        deviceInstalls: 4,
        updates: 11,
        activeDevices: 120,
      },
      {
        date: '2026-11-02',
        userInstalls: 2,
        userUninstalls: 0,
        deviceInstalls: 2,
        updates: 6,
        activeDevices: 121,
      },
    ]);
  });

  it('reads a month from the bucket, treats a missing file as no report, and explains access errors', async () => {
    const r = createPlayReportsReader(account, `gs://${BUCKET}/stats/installs/`);
    expect(await r.installs('com.eats.eatwise', '2026-11')).toHaveLength(2);
    expect(await r.installs('com.eats.eatwise', '2026-09')).toBeNull();
    await expect(r.installs('com.eats.eatwise', '2026-10')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('rejects a report whose columns changed instead of guessing', () => {
    expect(() => parseInstallsOverview('Date,Package\n2026-11-01,x', 'x')).toThrow(
      /unexpected format/,
    );
  });
});
