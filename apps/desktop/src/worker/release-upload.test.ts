import { describe, expect, it, vi } from 'vitest';
import { uploadIpa } from './release-upload';
import type { runTests } from './test-runner';

const secret = {
  kind: 'asc' as const,
  secret: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
  meta: { keyId: 'ABC123XYZ9', issuerId: '00000000-0000-4000-8000-000000000009' },
};
const readVersion = async () => ({ version: '1.2.0', buildNumber: '42' });

describe('uploadIpa', () => {
  it('runs altool with the key in a private folder, then removes it', async () => {
    let keyDir = '';
    const run = vi.fn<typeof runTests>(async (o) => {
      keyDir = o.env.API_PRIVATE_KEYS_DIR ?? '';
      const { readFile } = await import('node:fs/promises');
      expect(await readFile(`${keyDir}/AuthKey_ABC123XYZ9.p8`, 'utf8')).toBe(secret.secret);
      return {
        exitCode: 0,
        timedOut: false,
        stopped: false,
        durationMs: 1,
        tail: 'UPLOAD SUCCEEDED',
      };
    });
    await expect(
      uploadIpa('/b/app.ipa', secret, { path: '/usr/bin', run, readVersion }),
    ).resolves.toMatchObject({ uploaded: true, version: '1.2.0', buildNumber: '42' });
    expect(run.mock.calls[0]?.[0].argv).toEqual([
      'xcrun',
      'altool',
      '--upload-app',
      '--type',
      'ios',
      '--file',
      '/b/app.ipa',
      '--apiKey',
      'ABC123XYZ9',
      '--apiIssuer',
      '00000000-0000-4000-8000-000000000009',
    ]);
    const { stat } = await import('node:fs/promises');
    await expect(stat(keyDir)).rejects.toThrow();
  });

  it('treats a build Apple already has as done, and keeps the key out of errors', async () => {
    const already = vi.fn<typeof runTests>(async () => ({
      exitCode: 1,
      timedOut: false,
      stopped: false,
      durationMs: 1,
      tail: 'ERROR: The bundle version must be higher than the previously uploaded version.',
    }));
    await expect(
      uploadIpa('/b/app.ipa', secret, { path: '', run: already, readVersion }),
    ).resolves.toMatchObject({
      uploaded: false,
    });
    const leaky = vi.fn<typeof runTests>(async () => ({
      exitCode: 1,
      timedOut: false,
      stopped: false,
      durationMs: 1,
      tail: `bad key ${secret.secret}`,
    }));
    const err = await uploadIpa('/b/app.ipa', secret, { path: '', run: leaky, readVersion }).catch(
      (e: Error) => e,
    );
    expect(String((err as Error).message)).not.toContain('PRIVATE KEY');
  });
});
