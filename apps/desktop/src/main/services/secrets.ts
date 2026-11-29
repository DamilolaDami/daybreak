import { join } from 'node:path';
import { app, safeStorage } from 'electron';
import { appError, type SecretStore } from '@daybreak/core';
import { createFileSecretStore } from '@daybreak/secrets';

let store: Promise<SecretStore> | null = null;

/**
 * Secrets file encrypted with Electron safeStorage (Keychain on macOS, DPAPI
 * on Windows, libsecret on Linux). Main-process only (AGENTS.md §2.3).
 */
export function secrets(): Promise<SecretStore> {
  store ??= open().catch((err: unknown) => {
    store = null; // let a later call retry (e.g. after unlocking a keyring)
    throw err;
  });
  return store;
}

async function open(): Promise<SecretStore> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    throw appError(
      'UNAVAILABLE',
      'Secure storage is not available on this system, so keys cannot be saved.',
    );
  }
  // Linux without a keyring falls back to a hard-coded key: refuse rather than pretend.
  if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') {
    throw appError(
      'UNAVAILABLE',
      'No system keyring found. Install gnome-keyring or KWallet to save keys.',
    );
  }
  return createFileSecretStore(join(app.getPath('userData'), 'secrets.json'), {
    encrypt: (plain) => safeStorage.encryptStringAsync(plain),
    decrypt: async (data) => {
      const r = await safeStorage.decryptStringAsync(data);
      return { plain: r.result, stale: r.shouldReEncrypt };
    },
  });
}
