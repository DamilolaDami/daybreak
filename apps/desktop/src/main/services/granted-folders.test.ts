import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GrantedFolder } from '@daybreak/contracts';
import {
  checkGrant,
  isSecretFile,
  listFolder,
  readFolderFile,
  resolveGranted,
  resolveGrantedDir,
  searchFolders,
  type FolderPlaces,
} from './granted-folders';

/** The smallest PNG header imageSize can read. */
const png = (w: number, h: number) => {
  const b = Buffer.alloc(33);
  b.writeUInt32BE(0x89504e47, 0);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};

let root: string;
let places: FolderPlaces;
let grant: GrantedFolder[];
let notes: string;

beforeAll(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'daybreak-folders-')));
  const home = join(root, 'home');
  places = { home, userData: join(home, 'Library', 'Application Support', 'Daybreak') };
  notes = join(home, 'notes');
  await mkdir(join(home, '.ssh'), { recursive: true });
  await mkdir(places.userData, { recursive: true });
  await mkdir(join(notes, 'node_modules', 'pkg'), { recursive: true });
  await mkdir(join(notes, '.hidden'), { recursive: true });
  await mkdir(join(notes, 'launch'), { recursive: true });
  await writeFile(join(home, '.ssh', 'id_ed25519'), 'secret');
  await writeFile(join(home, 'outside.txt'), 'Kiln outside');
  await writeFile(join(notes, 'launch', 'copy.md'), '# Launch\nKiln makes pottery logs easy\n');
  await writeFile(join(notes, 'kiln-ideas.txt'), 'nothing here');
  await writeFile(join(notes, '.env'), 'KILN_TOKEN=abc');
  await writeFile(join(notes, 'AuthKey_ABC.p8'), 'kiln');
  await writeFile(join(notes, 'service-account.json'), '{"kiln":1}');
  await writeFile(join(notes, 'key.txt'), '-----BEGIN PRIVATE KEY-----\nkiln\n');
  await writeFile(join(notes, 'node_modules', 'pkg', 'a.js'), 'kiln');
  await writeFile(join(notes, '.hidden', 'a.txt'), 'kiln');
  await symlink(join(home, 'outside.txt'), join(notes, 'escape.txt'));
  await writeFile(join(notes, 'launch', 'shot.png'), png(1290, 2796));
  await mkdir(join(notes, '.git'));
  await writeFile(join(notes, '.git', 'config'), 'url = https://token@github.com/x');
  grant = [{ path: notes, name: 'notes', addedAt: 0 }];
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('checkGrant', () => {
  it('accepts a specific folder and returns its real path', async () => {
    expect(await checkGrant(notes, places)).toEqual({ path: notes, name: 'notes' });
  });

  it('refuses broad folders, secret places and Daybreak’s own data', async () => {
    await expect(checkGrant(places.home, places)).rejects.toThrow(/too broad/);
    await expect(checkGrant('/', places)).rejects.toThrow(/too broad/);
    await expect(checkGrant(join(places.home, '.ssh'), places)).rejects.toThrow(/keys/);
    await expect(checkGrant(places.userData, places)).rejects.toThrow(/keys|Daybreak/);
    await expect(checkGrant('relative/path', places)).rejects.toThrow(/on this Mac/);
  });
});

describe('reading', () => {
  it('reads a text file in a grant, with numbered lines', async () => {
    const r = await readFolderFile(grant, join(notes, 'launch', 'copy.md'), places);
    expect(r.content).toBe('1: # Launch\n2: Kiln makes pottery logs easy\n3: ');
  });

  it('refuses secrets, private keys, symlink escapes and paths outside a grant', async () => {
    for (const f of ['.env', 'AuthKey_ABC.p8', 'service-account.json'])
      await expect(resolveGranted(grant, join(notes, f), places)).rejects.toThrow(/secret/);
    await expect(readFolderFile(grant, join(notes, 'key.txt'), places)).rejects.toThrow(
      /private key/,
    );
    await expect(resolveGranted(grant, join(notes, 'escape.txt'), places)).rejects.toThrow(
      /isn’t in a folder you granted/,
    );
    await expect(resolveGranted(grant, join(places.home, 'outside.txt'), places)).rejects.toThrow(
      /isn’t in a folder you granted/,
    );
    await expect(resolveGranted(grant, 'launch/copy.md', places)).rejects.toThrow(/full path/);
  });

  it('knows secret file names', () => {
    expect(
      ['.env.local', 'id_rsa', 'client_secret_123.json', 'release.keystore'].every(isSecretFile),
    ).toBe(true);
    expect(['copy.md', 'package.json', 'screens.png'].some(isSecretFile)).toBe(false);
  });
});

describe('searchFolders', () => {
  it('finds names and text, skipping secrets, hidden and dependency folders and symlinks', async () => {
    const r = await searchFolders([notes], 'KILN', places);
    const found = r.matches.map((m) => `${m.path.slice(notes.length + 1)}:${m.line ?? m.text}`);
    expect(found.sort()).toEqual(['kiln-ideas.txt:file', 'launch/copy.md:2']);
    expect(r.truncated).toBe(false);
  });

  it('stops at the match limit and says so', async () => {
    const r = await searchFolders([notes], 'kiln', places, { limit: 1 });
    expect(r.matches).toHaveLength(1);
    expect(r).toMatchObject({ truncated: true, stoppedBy: 'matches' });
  });
});

describe('folders inside a grant', () => {
  it('lists a subfolder with image sizes, leaving out hidden entries, secrets and symlinks', async () => {
    const r = await listFolder(grant, notes, places);
    expect(r.entries.map((e) => e.name)).toEqual([
      'launch',
      'node_modules',
      'key.txt',
      'kiln-ideas.txt',
    ]);
    const launch = await listFolder(grant, join(notes, 'launch'), places);
    expect(launch.entries).toContainEqual(
      expect.objectContaining({ name: 'shot.png', width: 1290, height: 2796 }),
    );
  });

  it('scopes to a subfolder but never into a hidden one', async () => {
    expect((await resolveGrantedDir(grant, join(notes, 'launch'), places)).root).toBe(notes);
    await expect(resolveGranted(grant, join(notes, '.git', 'config'), places)).rejects.toThrow(
      /hidden folder/,
    );
    await expect(resolveGrantedDir(grant, join(notes, '.git'), places)).rejects.toThrow(
      /hidden folder/,
    );
  });
});
