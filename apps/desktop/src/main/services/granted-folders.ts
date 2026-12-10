import { open, opendir, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute, join, sep } from 'node:path';
import type { GrantedFolder } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { imageSize } from './screenshots';

/**
 * Read-only access to folders the user granted (ADR 0028). Every path is
 * resolved and checked on every call, so a symlink can't lead outside a
 * grant, and secret-shaped files are never read even inside one.
 */
export interface FolderPlaces {
  home: string;
  /** Daybreak's own data (database, secret file): never readable. */
  userData: string;
}

const MAX_FILE_BYTES = 512 * 1024;
const MAX_LINES = 400;

const inside = (child: string, parent: string) =>
  child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep);

/** Places that hold credentials; never granted, never walked into. */
const secretPlaces = (p: FolderPlaces) =>
  ['.ssh', '.gnupg', '.aws', '.config/gcloud', '.kube', '.docker', 'Library'].map((d) =>
    join(p.home, d),
  );

const SECRET_DIRS = new Set(['.ssh', '.gnupg', '.aws', '.kube', '.docker', 'Keychains']);
const SKIP_DIRS = new Set(['node_modules', 'Pods', 'DerivedData', 'build', 'dist', '.build']);
const SECRET_EXT = new Set([
  '.p8',
  '.pem',
  '.key',
  '.p12',
  '.pfx',
  '.keystore',
  '.jks',
  '.mobileprovision',
  '.keychain',
  '.keychain-db',
  '.gpg',
  '.asc',
  '.ppk',
]);
const SECRET_NAMES = new Set([
  '.netrc',
  '.npmrc',
  '.pypirc',
  '.git-credentials',
  '.htpasswd',
  'credentials',
  'id_rsa',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
]);
const BINARY_EXT = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.heic',
  '.ico',
  '.icns',
  '.psd',
  '.sketch',
  '.fig',
  '.pdf',
  '.zip',
  '.gz',
  '.tar',
  '.dmg',
  '.ipa',
  '.apk',
  '.aab',
  '.mp3',
  '.wav',
  '.mp4',
  '.mov',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.so',
  '.dylib',
  '.a',
  '.o',
  '.jar',
  '.class',
  '.sqlite',
  '.db',
]);

/** Files that look like they hold a secret, by name alone. */
export function isSecretFile(name: string): boolean {
  const n = name.toLowerCase();
  if (n === '.env' || n.startsWith('.env.') || n.endsWith('.env')) return true;
  if (SECRET_NAMES.has(n) || n.startsWith('id_rsa') || n.startsWith('id_ed25519')) return true;
  if (SECRET_EXT.has(extname(n))) return true;
  // Service-account and OAuth client files are JSON named like these.
  return (
    extname(n) === '.json' &&
    /(credential|secret|service[-_]?account|client_secret|token|key)/.test(n)
  );
}

const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;

/** Check a folder the user picked; returns its real path and name, or throws why not. */
export async function checkGrant(picked: string, places: FolderPlaces) {
  if (!isAbsolute(picked)) throw appError('INVALID_INPUT', 'Choose a folder on this Mac.');
  const path = await realpath(picked).catch(() => {
    throw appError('NOT_FOUND', 'That folder no longer exists.');
  });
  if (!(await stat(path)).isDirectory()) throw appError('INVALID_INPUT', 'Choose a folder.');
  const real = (p: string) => realpath(p).catch(() => p);
  const home = await real(places.home);
  const userData = await real(places.userData);
  const tooBroad = [
    sep,
    home,
    '/Users',
    '/System',
    '/Library',
    '/private',
    '/Volumes',
    join(home, 'Library'),
  ];
  if (tooBroad.includes(path))
    throw appError('INVALID_INPUT', 'That folder is too broad. Choose a folder inside it.');
  if (secretPlaces({ home, userData }).some((s) => inside(path, s)))
    throw appError(
      'INVALID_INPUT',
      'That folder holds keys or system files, so the agent can’t read it.',
    );
  if (inside(path, userData) || inside(userData, path))
    throw appError(
      'INVALID_INPUT',
      'That folder holds Daybreak’s own data, so the agent can’t read it.',
    );
  return { path, name: basename(path) || path };
}

/**
 * The real path of something the agent named, and the grant it's in. Refuses
 * paths outside every grant (a symlink can't lead out: the real path is
 * checked), hidden folders, and places that hold secrets.
 */
async function resolveInGrant(folders: GrantedFolder[], requested: string, places: FolderPlaces) {
  if (!isAbsolute(requested))
    throw appError('INVALID_INPUT', 'Use a full path from list_folder or search_folders.');
  const path = await realpath(requested).catch(() => {
    throw appError('NOT_FOUND', 'Nothing at that path.');
  });
  const grant = folders.find((f) => inside(path, f.path));
  if (!grant)
    throw appError(
      'INVALID_INPUT',
      'That isn’t in a folder you granted. Call list_granted_folders.',
    );
  const isDir = (await stat(path)).isDirectory();
  const parts = path.slice(grant.path.length).split(sep).filter(Boolean);
  const dirs = isDir ? parts : parts.slice(0, -1);
  if (
    dirs.some((p) => p.startsWith('.') || SECRET_DIRS.has(p)) ||
    secretPlaces(places).some((s) => inside(path, s)) ||
    inside(path, places.userData)
  )
    throw appError(
      'INVALID_INPUT',
      'That is in a hidden folder or one that may hold secrets, so the agent can’t read it.',
    );
  return { path, root: grant.path, isDir };
}

/** The real path of a file the agent asked for, if it's inside a grant and not a secret. */
export async function resolveGranted(
  folders: GrantedFolder[],
  requested: string,
  places: FolderPlaces,
): Promise<string> {
  const r = await resolveInGrant(folders, requested, places);
  if (r.isDir) throw appError('INVALID_INPUT', 'That is a folder; use list_folder.');
  if (isSecretFile(basename(r.path)))
    throw appError('INVALID_INPUT', 'That file may hold a secret, so the agent can’t read it.');
  return r.path;
}

/** A folder inside a grant (or the grant itself), with the grant it belongs to. */
export async function resolveGrantedDir(
  folders: GrantedFolder[],
  requested: string,
  places: FolderPlaces,
): Promise<{ path: string; root: string }> {
  const r = await resolveInGrant(folders, requested, places);
  if (!r.isDir) throw appError('INVALID_INPUT', 'That is a file, not a folder.');
  return { path: r.path, root: r.root };
}

const IMAGE = /\.(png|jpe?g)$/i;

/**
 * What one folder holds: subfolders first, then files with their sizes, and
 * pixel sizes for PNG/JPEG. Hidden entries, secret files and symlinks are left out.
 */
export async function listFolder(
  folders: GrantedFolder[],
  requested: string,
  places: FolderPlaces,
  limit = 200,
) {
  const { path } = await resolveGrantedDir(folders, requested, places);
  const entries = (await readdir(path, { withFileTypes: true })).filter(
    (e) =>
      !e.name.startsWith('.') &&
      !e.isSymbolicLink() &&
      (e.isDirectory() ? !SECRET_DIRS.has(e.name) : e.isFile() && !isSecretFile(e.name)),
  );
  entries.sort(
    (a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name),
  );
  const shown = [];
  for (const e of entries.slice(0, limit)) {
    const full = join(path, e.name);
    if (e.isDirectory()) {
      shown.push({ name: e.name, kind: 'folder' as const });
      continue;
    }
    const size = (await stat(full)).size;
    const dims = IMAGE.test(e.name) ? await probeImage(full) : null;
    shown.push({
      name: e.name,
      kind: 'file' as const,
      size,
      ...(dims ? { width: dims.width, height: dims.height } : {}),
    });
  }
  return { path, entries: shown, truncated: entries.length > limit, total: entries.length };
}

/** Pixel size from the start of a PNG or JPEG, or null. */
async function probeImage(path: string) {
  const handle = await open(path, 'r').catch(() => null);
  if (!handle) return null;
  try {
    const buffer = Buffer.alloc(256 * 1024);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return imageSize(buffer.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}

/** A text file's contents, refusing binaries, large files and private keys. */
async function readText(path: string): Promise<string | null> {
  if (BINARY_EXT.has(extname(path).toLowerCase())) return null;
  const s = await stat(path);
  if (!s.isFile() || s.size > MAX_FILE_BYTES) return null;
  const text = await readFile(path, 'utf8');
  if (text.includes('\0') || PRIVATE_KEY.test(text)) return null;
  return text;
}

/** Numbered lines of one file in a granted folder (at most 400 per call). */
export async function readFolderFile(
  folders: GrantedFolder[],
  requested: string,
  places: FolderPlaces,
  from = 1,
  to?: number,
) {
  const path = await resolveGranted(folders, requested, places);
  const text = await readText(path);
  if (text === null)
    throw appError(
      'INVALID_INPUT',
      'That file is binary, over 512 KB, or holds a private key, so it can’t be read.',
    );
  const all = text.split('\n');
  const start = Math.max(1, from);
  const end = Math.min(all.length, to ?? start + MAX_LINES - 1, start + MAX_LINES - 1);
  return {
    path,
    totalLines: all.length,
    from: start,
    to: end,
    content: all
      .slice(start - 1, end)
      .map((l, i) => `${start + i}: ${l}`)
      .join('\n'),
  };
}

export interface FolderMatch {
  path: string;
  /** Null for a file or folder whose name matched. */
  line: number | null;
  text: string;
}

/**
 * Case-insensitive literal search of names and text in granted folders.
 * Symlinks are not followed; hidden, build and secret folders are skipped.
 */
export async function searchFolders(
  roots: string[],
  query: string,
  places: FolderPlaces,
  opts: { limit?: number; maxFiles?: number; deadlineMs?: number; now?: () => number } = {},
) {
  const { limit = 60, maxFiles = 20_000, deadlineMs = 10_000, now = Date.now } = opts;
  const q = query.toLowerCase();
  const stopAt = now() + deadlineMs;
  const matches: FolderMatch[] = [];
  let files = 0;
  let cut: 'matches' | 'files' | 'time' | null = null;
  const blocked = [...secretPlaces(places), places.userData];
  const queue = [...roots];

  while (queue.length && !cut) {
    const dir = queue.shift() as string;
    const entries = await opendir(dir).catch(() => null);
    if (!entries) continue;
    for await (const e of entries) {
      if (matches.length >= limit) cut = 'matches';
      else if (files >= maxFiles) cut = 'files';
      else if (now() > stopAt) cut = 'time';
      if (cut) break;
      const path = join(dir, e.name);
      if (e.isSymbolicLink() || blocked.some((b) => inside(path, b))) continue;
      if (e.isDirectory()) {
        if (e.name.startsWith('.') || SKIP_DIRS.has(e.name) || SECRET_DIRS.has(e.name)) continue;
        if (e.name.toLowerCase().includes(q)) matches.push({ path, line: null, text: 'folder' });
        queue.push(path);
        continue;
      }
      if (!e.isFile() || isSecretFile(e.name)) continue;
      files += 1;
      if (e.name.toLowerCase().includes(q)) matches.push({ path, line: null, text: 'file' });
      const text = await readText(path).catch(() => null);
      if (!text) continue;
      let hits = 0;
      const lines = text.split('\n');
      for (let i = 0; i < lines.length && hits < 5 && matches.length < limit; i++) {
        const line = lines[i] ?? '';
        if (!line.toLowerCase().includes(q)) continue;
        matches.push({ path, line: i + 1, text: line.trim().slice(0, 240) });
        hits += 1;
      }
    }
  }
  return { matches, truncated: cut !== null, ...(cut ? { stoppedBy: cut } : {}) };
}
