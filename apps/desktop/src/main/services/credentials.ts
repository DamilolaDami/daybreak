import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { BrowserWindow, dialog } from 'electron';
import type { AscApp, CredentialSummary } from '@daybreak/contracts';
import { appError, type SecretRef, type StoredCredential } from '@daybreak/core';
import {
  createAscClient,
  IssuerIdSchema,
  keyIdFromFileName,
  KeyIdSchema,
  parseAdsKey,
  parseP8,
} from '@daybreak/connector-app-store-connect';
import {
  createPlayClient,
  PackageNameSchema,
  parseServiceAccount,
} from '@daybreak/connector-google-play';
import { secrets } from './secrets';

/**
 * Store credentials, end to end in the main process: the key file is picked
 * with a native dialog and read here, verified against the store, encrypted
 * into the secret store, and only a summary goes back to the renderer.
 */

type FileKind = 'asc_p8' | 'play_json' | 'apple_ads_pem';
interface Staged {
  kind: FileKind;
  content: string;
  fileName: string;
  expires: number;
}

const STAGING_TTL_MS = 10 * 60_000;
const MAX_KEY_FILE_BYTES = 64 * 1024;
const staged = new Map<string, Staged>();

/** Worker calls this needs; the worker owns the database. */
export interface CredentialDb {
  get(id: string): Promise<StoredCredential | null>;
  findByFingerprint(
    kind: 'asc' | 'play' | 'revenuecat' | 'sentry' | 'apple_ads',
    fingerprint: string,
  ): Promise<StoredCredential | null>;
  save(
    c: Omit<StoredCredential, 'addedAt' | 'vendorNumber' | 'reportsBucket'>,
  ): Promise<StoredCredential>;
  /** Every saved credential with its non-secret metadata (main only). */
  list(): Promise<StoredCredential[]>;
}

/** Credential rows live in the worker's database; reach them through its channels. */
export function makeCredentialDb(
  call: (
    channel:
      'credentials.get' | 'credentials.findByFingerprint' | 'credentials.save' | 'credentials.all',
    input: unknown,
  ) => Promise<unknown>,
): CredentialDb {
  return {
    get: (id) => call('credentials.get', { id }) as Promise<StoredCredential | null>,
    findByFingerprint: (kind, fingerprint) =>
      call('credentials.findByFingerprint', {
        kind,
        fingerprint,
      }) as Promise<StoredCredential | null>,
    save: (c) => call('credentials.save', c) as Promise<StoredCredential>,
    list: () => call('credentials.all', {}) as Promise<StoredCredential[]>,
  };
}

export const toSummary = (c: StoredCredential): CredentialSummary => ({
  id: c.id,
  kind: c.kind,
  label: c.label,
  last4: c.last4,
  detail: c.detail,
  addedAt: c.addedAt,
  vendorNumber: c.vendorNumber,
  reportsBucket: c.reportsBucket,
});

/** A picked key file, once; throws if it expired or is the wrong kind. */
export function takeStaged(id: string, kind: FileKind): Staged {
  const s = staged.get(id);
  if (!s || s.kind !== kind || s.expires < Date.now()) {
    staged.delete(id);
    throw appError('INVALID_INPUT', 'Choose the key file again.');
  }
  return s;
}

const PICK: Record<FileKind, { title: string; name: string; ext: string }> = {
  asc_p8: {
    title: 'Choose your App Store Connect key (.p8)',
    name: 'App Store Connect key',
    ext: 'p8',
  },
  play_json: {
    title: 'Choose your service-account key (.json)',
    name: 'Service-account key',
    ext: 'json',
  },
  apple_ads_pem: {
    title: 'Choose your Apple Ads private key (.pem)',
    name: 'Apple Ads private key',
    ext: 'pem',
  },
};

export async function pickKeyFile(kind: FileKind) {
  const win = BrowserWindow.getFocusedWindow();
  const pick = PICK[kind];
  const options: Electron.OpenDialogOptions = {
    title: pick.title,
    properties: ['openFile'],
    filters: [{ name: pick.name, extensions: [pick.ext] }],
  };
  const res = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  const path = res.filePaths[0];
  if (res.canceled || !path) return null;

  if ((await stat(path)).size > MAX_KEY_FILE_BYTES) {
    throw appError('INVALID_INPUT', 'That file is too large to be a key file.');
  }
  const content = await readFile(path, 'utf8');
  const fileName = basename(path);
  // Validate now so the user hears about a wrong file immediately.
  let keyId: string | null = null;
  let clientEmail: string | null = null;
  if (kind === 'asc_p8') {
    parseP8(content);
    keyId = keyIdFromFileName(fileName);
  } else if (kind === 'apple_ads_pem') {
    parseAdsKey(content);
  } else {
    clientEmail = parseServiceAccount(content).clientEmail;
  }

  for (const [id, s] of staged) if (s.expires < Date.now()) staged.delete(id);
  const stagingId = randomUUID();
  staged.set(stagingId, { kind, content, fileName, expires: Date.now() + STAGING_TTL_MS });
  return { stagingId, fileName, keyId, clientEmail };
}

export async function connectAsc(
  db: CredentialDb,
  input: { issuerId: string; keyId: string; stagingId: string },
): Promise<{ credential: CredentialSummary; apps: AscApp[] }> {
  const issuerId = parseOr(IssuerIdSchema, input.issuerId);
  const keyId = parseOr(KeyIdSchema, input.keyId.toUpperCase());
  const file = takeStaged(input.stagingId, 'asc_p8');
  const privateKey = parseP8(file.content);

  // Proves the key works before anything is saved.
  const apps = await createAscClient({ issuerId, keyId, privateKey }).listApps();

  const fingerprint = `${issuerId}:${keyId}`;
  const existing = await db.findByFingerprint('asc', fingerprint);
  const id = existing?.id ?? randomUUID();
  const secretRef: SecretRef = existing?.secretRef ?? `secret:asc:${id}`;
  await (await secrets()).set(secretRef, privateKey);
  staged.delete(input.stagingId);

  const saved = await db.save({
    id,
    kind: 'asc',
    label: `App Store Connect key ${keyId}`,
    last4: keyId.slice(-4),
    detail: `Key ${keyId} · Issuer ${issuerId.slice(0, 8)}… · ${apps.length} app${apps.length === 1 ? '' : 's'}`,
    secretRef,
    fingerprint,
    meta: { issuerId, keyId },
  });
  return { credential: toSummary(saved), apps };
}

export async function ascApps(db: CredentialDb, credentialId: string): Promise<{ apps: AscApp[] }> {
  const c = await requireCredential(db, credentialId, 'asc');
  const privateKey = await (await secrets()).get(c.secretRef);
  const { issuerId, keyId } = c.meta;
  if (!privateKey || !issuerId || !keyId)
    throw appError('NOT_FOUND', 'This key is missing. Add it again.');
  return { apps: await createAscClient({ issuerId, keyId, privateKey }).listApps() };
}

export async function connectPlay(
  db: CredentialDb,
  input: { stagingId: string; packageName: string },
): Promise<{ credential: CredentialSummary }> {
  const packageName = parseOr(PackageNameSchema, input.packageName);
  const file = takeStaged(input.stagingId, 'play_json');
  const account = parseServiceAccount(file.content);

  await createPlayClient(account).checkPackage(packageName);

  const fingerprint = account.clientEmail;
  const existing = await db.findByFingerprint('play', fingerprint);
  const id = existing?.id ?? randomUUID();
  const secretRef: SecretRef = existing?.secretRef ?? `secret:play:${id}`;
  await (await secrets()).set(secretRef, file.content);
  staged.delete(input.stagingId);

  const saved = await db.save({
    id,
    kind: 'play',
    label: account.clientEmail,
    last4: account.projectId.slice(-4).padStart(4, '•'),
    detail: `Service account · project ${account.projectId}`,
    secretRef,
    fingerprint,
    meta: { clientEmail: account.clientEmail, projectId: account.projectId },
  });
  return { credential: toSummary(saved) };
}

export async function checkPlay(
  db: CredentialDb,
  input: { credentialId: string; packageName: string },
): Promise<{ ok: true }> {
  const c = await requireCredential(db, input.credentialId, 'play');
  const json = await (await secrets()).get(c.secretRef);
  if (!json) throw appError('NOT_FOUND', 'This service account is missing. Add it again.');
  await createPlayClient(parseServiceAccount(json)).checkPackage(
    parseOr(PackageNameSchema, input.packageName),
  );
  return { ok: true };
}

/**
 * A credential's secret for one worker job. Only store keys (asc, play), and
 * only for a credential that exists in the database.
 */
export async function secretForCredential(db: CredentialDb, credentialId: string) {
  const c = await db.get(credentialId);
  if (!c || (c.kind !== 'asc' && c.kind !== 'play' && c.kind !== 'sentry'))
    throw appError('NOT_FOUND', 'That saved key no longer exists.');
  const secret = await (await secrets()).get(c.secretRef);
  if (!secret) throw appError('NOT_FOUND', 'This key is missing from the keychain. Add it again.');
  return { kind: c.kind, secret, meta: c.meta };
}

/** An App Store Connect client for a saved key (main process only). */
/** `background` work gives way when the key's hourly budget runs low (see rate-gate). */
export async function ascClientFor(
  db: CredentialDb,
  credentialId: string,
  opts: { priority?: 'user' | 'background' } = {},
) {
  const c = await requireCredential(db, credentialId, 'asc');
  const privateKey = await (await secrets()).get(c.secretRef);
  const { issuerId, keyId } = c.meta;
  if (!privateKey || !issuerId || !keyId)
    throw appError('NOT_FOUND', 'This key is missing. Add it again.');
  return createAscClient({ issuerId, keyId, privateKey }, opts);
}

/** A saved service account, parsed (main process only; never leaves main). */
export async function playAccountFor(db: CredentialDb, credentialId: string) {
  const c = await requireCredential(db, credentialId, 'play');
  const json = await (await secrets()).get(c.secretRef);
  if (!json) throw appError('NOT_FOUND', 'This service account is missing. Add it again.');
  return parseServiceAccount(json);
}

/** A Google Play client for a saved service account (main process only). */
export async function playClientFor(db: CredentialDb, credentialId: string) {
  const c = await requireCredential(db, credentialId, 'play');
  const json = await (await secrets()).get(c.secretRef);
  if (!json) throw appError('NOT_FOUND', 'This service account is missing. Add it again.');
  return createPlayClient(parseServiceAccount(json));
}

export async function pickFolder(
  title = 'Choose the app’s repository folder',
): Promise<{ path: string | null }> {
  const win = BrowserWindow.getFocusedWindow();
  const options: Electron.OpenDialogOptions = {
    title,
    properties: ['openDirectory'],
  };
  const res = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  return { path: res.canceled ? null : (res.filePaths[0] ?? null) };
}

async function requireCredential(db: CredentialDb, id: string, kind: 'asc' | 'play') {
  const c = await db.get(id);
  if (!c || c.kind !== kind) throw appError('NOT_FOUND', 'That saved key no longer exists.');
  return c;
}

export function parseOr<T>(
  schema: {
    safeParse(
      v: unknown,
    ): { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
  },
  v: unknown,
): T {
  const r = schema.safeParse(v);
  if (!r.success)
    throw appError('INVALID_INPUT', r.error.issues[0]?.message ?? 'Check this value.');
  return r.data;
}
