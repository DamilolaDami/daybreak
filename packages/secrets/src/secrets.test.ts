import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createFileSecretStore, last4, type Cipher } from './file-store';
import { redactSecrets } from './redact';

const flip = (b: Buffer, k: number) => Buffer.from([...b].map((x) => x ^ k));
const xor: Cipher = {
  encrypt: async (s) => flip(Buffer.from(s), 0x5a),
  decrypt: async (b) => ({ plain: flip(b, 0x5a).toString(), stale: false }),
};

describe('file secret store', () => {
  it('round-trips and never writes plaintext', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'db-sec-')), 'secrets.json');
    const store = createFileSecretStore(path, xor);
    await store.set('secret:asc', 'sk-live-abcdef1234');
    expect(await store.get('secret:asc')).toBe('sk-live-abcdef1234');
    expect(await readFile(path, 'utf8')).not.toContain('abcdef');
    expect(await store.list()).toEqual(['secret:asc']);
    await store.delete('secret:asc');
    expect(await store.get('secret:asc')).toBeNull();
  });

  it('serialises concurrent writes', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'db-sec-')), 'secrets.json');
    const store = createFileSecretStore(path, xor);
    await Promise.all(['a', 'b', 'c'].map((k) => store.set(`secret:${k}`, k)));
    expect((await store.list()).sort()).toEqual(['secret:a', 'secret:b', 'secret:c']);
  });

  it('shows only the last four characters', () => {
    expect(last4('sk-abcdef9876')).toBe('9876');
    expect(last4('ab')).toBe('••ab');
  });
});

describe('key rotation', () => {
  it('re-encrypts entries the OS marks as stale', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'db-sec-')), 'secrets.json');
    let key = 0x11;
    const rotating: Cipher = {
      encrypt: async (s) => flip(Buffer.from(s), key),
      // Old-key data still decrypts, but is flagged for re-encryption.
      decrypt: async (b) => {
        const asNew = flip(b, key).toString();
        return asNew.startsWith('v:')
          ? { plain: asNew, stale: false }
          : { plain: flip(b, 0x11).toString(), stale: true };
      },
    };
    const store = createFileSecretStore(path, rotating);
    await store.set('secret:a', 'v:hello');
    const before = await readFile(path, 'utf8');
    key = 0x22;
    expect(await store.get('secret:a')).toBe('v:hello');
    expect(await readFile(path, 'utf8')).not.toBe(before);
    expect(await store.get('secret:a')).toBe('v:hello');
  });
});

describe('redactSecrets', () => {
  it('scrubs keys, JWTs, PEM blocks and bearer tokens', () => {
    const out = redactSecrets(
      'k=sk-ant-abc123def456 g=AIzaSyA1234567890abcdefghij jwt=eyJhbGc.eyJzdWI.sig ' +
        'Authorization: Bearer abc.def ' +
        '-----BEGIN PRIVATE KEY-----\nMIG\n-----END PRIVATE KEY-----',
    );
    expect(out).not.toMatch(/sk-ant|AIzaSy|eyJhbGc|abc\.def|MIG/);
  });
});
