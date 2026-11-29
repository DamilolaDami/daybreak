import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { SecretRef, SecretStore } from '@daybreak/core';

/**
 * The encryption half, injected so this package never imports Electron.
 * Main passes Electron `safeStorage`; tests pass a fake; the daemon passes a
 * key from an env var or mounted file.
 */
export interface Cipher {
  encrypt(plain: string): Promise<Buffer>;
  /** `stale`: decrypted fine but should be re-encrypted (e.g. the OS key rotated). */
  decrypt(data: Buffer): Promise<{ plain: string; stale: boolean }>;
}

type FileShape = Record<string, string>; // ref -> base64(ciphertext)

/**
 * Secrets in their own encrypted file, never in SQLite. Each value is
 * encrypted separately so reading one never decrypts the others.
 * Writes are atomic (write temp, then rename).
 */
export function createFileSecretStore(path: string, cipher: Cipher): SecretStore {
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn, fn);
    chain = next.catch(() => undefined);
    return next;
  };

  async function load(): Promise<FileShape> {
    try {
      const parsed: unknown = JSON.parse(await readFile(path, 'utf8'));
      if (!parsed || typeof parsed !== 'object') return {};
      return Object.fromEntries(
        Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === 'string'),
      );
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw err;
    }
  }

  async function save(data: FileShape): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    await writeFile(tmp, JSON.stringify(data), { mode: 0o600 });
    await rename(tmp, path);
  }

  return {
    get: (ref) =>
      serial(async () => {
        const data = await load();
        const v = data[ref];
        if (v === undefined) return null;
        const { plain, stale } = await cipher.decrypt(Buffer.from(v, 'base64'));
        if (stale) {
          data[ref] = (await cipher.encrypt(plain)).toString('base64');
          await save(data);
        }
        return plain;
      }),
    set: (ref, value) =>
      serial(async () => {
        const data = await load();
        data[ref] = (await cipher.encrypt(value)).toString('base64');
        await save(data);
      }),
    delete: (ref) =>
      serial(async () => {
        const data = await load();
        await save(Object.fromEntries(Object.entries(data).filter(([k]) => k !== ref)));
      }),
    list: () => serial(async () => Object.keys(await load()) as SecretRef[]),
  };
}

export function createMemorySecretStore(): SecretStore {
  const m = new Map<SecretRef, string>();
  return {
    get: async (ref) => m.get(ref) ?? null,
    set: async (ref, v) => void m.set(ref, v),
    delete: async (ref) => void m.delete(ref),
    list: async () => [...m.keys()],
  };
}

/** What the UI may see: the last four characters, nothing else. */
export const last4 = (secret: string): string => secret.slice(-4).padStart(4, '•');
