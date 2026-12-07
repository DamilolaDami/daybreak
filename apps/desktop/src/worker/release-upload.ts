import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appError } from '@daybreak/core';
import {
  createPlayClient,
  parseServiceAccount,
  uploadBundleToInternal,
} from '@daybreak/connector-google-play';
import type { WorkerRequests } from '../shared/worker-protocol';
import { readIpaVersion, type IpaVersion } from './ipa-version';
import { runTests } from './test-runner';

type Secret = WorkerRequests['secret.forCredential']['result'];

/**
 * Upload a built .ipa with Apple's own tool and the App Store Connect key
 * Daybreak already holds. The key is written to a private temporary folder
 * only for the upload (altool reads keys from API_PRIVATE_KEYS_DIR) and
 * removed straight after.
 */
export async function uploadIpa(
  ipa: string,
  secret: Secret,
  opts: {
    path: string;
    run?: typeof runTests;
    signal?: AbortSignal;
    onOutput?(chunk: string): void;
    /** Reads the .ipa's version; replaced in tests. */
    readVersion?: (ipa: string, path: string) => Promise<IpaVersion | null>;
  },
) {
  // Read before uploading, so a ship plan can find this exact build afterwards.
  const v = await (opts.readVersion ?? readIpaVersion)(ipa, opts.path);
  const found = { version: v?.version ?? null, buildNumber: v?.buildNumber ?? null };
  const { issuerId, keyId } = secret.meta;
  if (secret.kind !== 'asc' || !issuerId || !keyId || !/^[A-Z0-9]{6,20}$/.test(keyId))
    throw appError('NOT_FOUND', 'The App Store key is incomplete. Add it again.');
  const dir = await mkdtemp(join(tmpdir(), 'daybreak-asc-'));
  try {
    await chmod(dir, 0o700);
    await writeFile(join(dir, `AuthKey_${keyId}.p8`), secret.secret, { mode: 0o600 });
    const r = await (opts.run ?? runTests)({
      argv: [
        'xcrun',
        'altool',
        '--upload-app',
        '--type',
        'ios',
        '--file',
        ipa,
        '--apiKey',
        keyId,
        '--apiIssuer',
        issuerId,
      ],
      cwd: dir,
      env: { PATH: opts.path, HOME: process.env.HOME ?? dir, API_PRIVATE_KEYS_DIR: dir },
      timeoutMs: 40 * 60_000,
      ...(opts.signal ? { signal: opts.signal } : {}),
      ...(opts.onOutput ? { onOutput: opts.onOutput } : {}),
    });
    // A retry after a dropped connection: Apple already has this build.
    if (
      r.exitCode !== 0 &&
      /already been uploaded|bundle version must be higher|redundant binary/i.test(r.tail)
    )
      return { uploaded: false, note: 'App Store Connect already has this build.', ...found };
    if (r.exitCode !== 0 || r.timedOut || r.stopped)
      throw appError(
        'STORE_REJECTED',
        `The upload to App Store Connect failed.\n${r.tail.split('\n').slice(-12).join('\n').replaceAll(secret.secret, '[key]')}`,
      );
    return {
      uploaded: true,
      note: 'Uploaded. App Store Connect processes it in 5–30 minutes; TestFlight follows.',
      ...found,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Upload a built .aab to the internal testing track with the Play key Daybreak holds. */
export async function uploadAab(aab: string, secret: Secret, pkg: string, notes?: string) {
  if (secret.kind !== 'play')
    throw appError('NOT_FOUND', 'The Google Play key is incomplete. Add it again.');
  const r = await uploadBundleToInternal(
    createPlayClient(parseServiceAccount(secret.secret)),
    pkg,
    await readFile(aab),
    notes ? { notes } : {},
  );
  return {
    uploaded: !r.reused,
    versionCode: r.versionCode,
    note: `Version code ${r.versionCode} is on the internal testing track.`,
  };
}
